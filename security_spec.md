# RetroVault Arcade Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. Global `siteConfig`, `gameOverrides`, and `emulatorOverrides` may ONLY be created, updated, or deleted by the verified owner admin (`request.auth.token.email == 'samuke408@gmail.com' && request.auth.token.email_verified == true`) or an entry in `/admins/{uid}`.
2. All visitors (signed in or signed out) may read `siteConfig/global`, published `gameOverrides`, and published `emulatorOverrides`.
3. `userProfiles/{userId}` contains PII (`email`, `photoURL`) and MUST only be read or written by the matching authenticated user (`request.auth.uid == userId && request.auth.token.email_verified == true`) or admin.
4. Subcollections under `userProfiles/{userId}/...` (`vault`, `customGames`, `videos`, `playlists`) MUST verify both path ownership (`request.auth.uid == userId`), Master Gate existence of parent `/userProfiles/{userId}`, immutable `uid`, and strict field shapes.
5. Client writes can never mint admin privileges (`/admins/{adminId}` denies all client writes).
6. All timestamps (`createdAt`, `updatedAt`) MUST equal `request.time`.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Non-admin editing `siteConfig/global`**: Signed-in regular user attempts `setDoc('/siteConfig/global', ...)`.
2. **Unverified admin email spoof**: Token claims `email: 'samuke408@gmail.com'` with `email_verified: false` writing to `gameOverrides/test`.
3. **Ghost field injection on `gameOverrides`**: Admin payload includes extra undocumented field `isMasterHack: true`.
4. **Oversized string DoW attack**: `description` of 2,000+ chars on `emulatorOverrides/rom1` or `userProfiles/{uid}`.
5. **Malicious Document ID**: Path `gameOverrides/../../etc/passwd` or 300-char ID fails `isValidId()`.
6. **Cross-user PII scraping**: User B attempts `get('/userProfiles/userA')` or `list('/userProfiles')`.
7. **UID Spoofing on profile create**: User A creates `/userProfiles/userA` with `{ uid: 'userB', ... }`.
8. **Immutable `createdAt` tampering**: User A updates `/userProfiles/userA` changing `createdAt` to a past timestamp.
9. **Future client timestamp tampering**: User A writes `updatedAt: new Date(0)` instead of `serverTimestamp()`.
10. **Subcollection orphan write / Master Gate bypass**: User writes `/userProfiles/userA/customGames/g1` when parent `/userProfiles/userA` does not exist or has mismatched `uid`.
11. **Privilege escalation via `/admins`**: User A tries creating `/admins/userA` with `{ role: 'owner' }`.
12. **Array element poisoning**: User A writes `favoriteIds: [12345]` (number instead of string) or `favoriteIds` with 500 items.
