import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

export const OWNER_DEV_EMAIL = 'samuke408@gmail.com';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const OperationType = Object.freeze({
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
});

export function isOwnerAccount(user) {
  return Boolean(
    user &&
      user.emailVerified &&
      typeof user.email === 'string' &&
      user.email.toLowerCase() === OWNER_DEV_EMAIL
  );
}

export function normalizeDocId(rawId, fallbackPrefix = 'item') {
  const cleaned = String(rawId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 120);
  if (cleaned) return cleaned;
  return `${fallbackPrefix}-${Date.now()}`;
}

function clipStr(val, maxLen) {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function sanitizeStringArray(arr, maxItems, maxLen) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  const seen = new Set();
  for (const item of arr) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim().slice(0, maxLen);
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function handleFirestoreError(error, operationType, path) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid || null,
      email: auth.currentUser?.email || null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId || null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

if (typeof window !== 'undefined') {
  testConnection();
}

export function subscribeAuthState(callback) {
  return onAuthStateChanged(auth, callback);
}

export async function signInWithGoogleAccount() {
  const result = await signInWithPopup(auth, googleProvider);
  await ensureUserProfile(result.user);
  return result.user;
}

export async function signOutAccount() {
  await signOut(auth);
}

export async function ensureUserProfile(user) {
  if (!user || !user.uid) return null;
  const profilePath = `userProfiles/${user.uid}`;
  const ref = doc(db, 'userProfiles', user.uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const payload = {
        uid: user.uid,
        displayName: clipStr(user.displayName || user.email?.split('@')[0] || 'Retro Player', 80) || 'Retro Player',
        email: clipStr(user.email || '', 160),
        photoURL: clipStr(user.photoURL || '', 1000),
        gamerTag: clipStr((user.displayName || 'player').replace(/\s+/g, '').slice(0, 24), 40),
        bio: 'Exploring RetroVault Arcade.',
        favoriteIds: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(ref, payload);
      return payload;
    }
    return snap.data();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, profilePath);
    return null;
  }
}

export async function updateUserProfileDoc(uid, patch) {
  if (!uid) return;
  const profilePath = `userProfiles/${uid}`;
  const ref = doc(db, 'userProfiles', uid);
  try {
    const updatePayload = { updatedAt: serverTimestamp() };
    if (patch.displayName !== undefined) {
      updatePayload.displayName = clipStr(patch.displayName, 80) || 'Retro Player';
      if (auth.currentUser && auth.currentUser.uid === uid) {
        try {
          await updateProfile(auth.currentUser, { displayName: updatePayload.displayName });
        } catch {
          // Optional auth displayName sync
        }
      }
    }
    if (patch.photoURL !== undefined) {
      updatePayload.photoURL = clipStr(patch.photoURL, 1000);
    }
    if (patch.gamerTag !== undefined) {
      updatePayload.gamerTag = clipStr(patch.gamerTag, 40);
    }
    if (patch.bio !== undefined) {
      updatePayload.bio = clipStr(patch.bio, 240);
    }
    if (patch.favoriteIds !== undefined) {
      updatePayload.favoriteIds = sanitizeStringArray(patch.favoriteIds, 200, 128);
    }
    await updateDoc(ref, updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, profilePath);
  }
}

export function subscribeUserProfile(uid, onData, onError) {
  if (!uid) return () => {};
  const path = `userProfiles/${uid}`;
  return onSnapshot(
    doc(db, 'userProfiles', uid),
    (snap) => {
      onData(snap.exists() ? snap.data() : null);
    },
    (error) => {
      if (onError) onError(error);
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export function subscribeUserPreferences(uid, onData) {
  if (!uid) return () => {};
  const path = `userProfiles/${uid}/vault/preferences`;
  return onSnapshot(
    doc(db, 'userProfiles', uid, 'vault', 'preferences'),
    (snap) => {
      onData(snap.exists() ? snap.data() : null);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function saveUserPreferences(uid, settings) {
  if (!uid) return;
  const path = `userProfiles/${uid}/vault/preferences`;
  const ref = doc(db, 'userProfiles', uid, 'vault', 'preferences');
  const payload = {
    uid,
    theme: ['dark', 'light', 'win98'].includes(settings.theme) ? settings.theme : 'dark',
    proxyMode: ['auto', 'always', 'direct'].includes(settings.proxyMode) ? settings.proxyMode : 'auto',
    ffSpeed: Math.min(8, Math.max(1, Number(settings.ffSpeed) || 2)),
    tabCloak: clipStr(settings.tabCloak || 'default', 40),
    customCloakTitle: clipStr(settings.customCloakTitle || '', 120),
    crtOverlay: Boolean(settings.crtOverlay),
    soundFx: Boolean(settings.soundFx),
    panicEnabled: Boolean(settings.panicEnabled),
    panicKey: clipStr(settings.panicKey || 'Backquote', 24),
    panicMode: settings.panicMode === 'redirect' ? 'redirect' : 'decoy',
    panicUrl: clipStr(settings.panicUrl || 'https://classroom.google.com', 500),
    autoFullscreen: Boolean(settings.autoFullscreen),
    preventAccidentalClose: Boolean(settings.preventAccidentalClose),
    reduceMotion: Boolean(settings.reduceMotion),
    compactGrid: Boolean(settings.compactGrid),
    defaultTab: clipStr(settings.defaultTab || 'games', 24),
    searchEngine: clipStr(settings.searchEngine || 'bing', 24),
    updatedAt: serverTimestamp(),
  };
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const { uid: _omitUid, ...updateOnly } = payload;
      await updateDoc(ref, updateOnly);
    } else {
      await setDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadUserVaultCollections(uid) {
  if (!uid) return { customGames: [], videos: [], playlists: [] };
  const gamesPath = `userProfiles/${uid}/customGames`;
  const videosPath = `userProfiles/${uid}/videos`;
  const playlistsPath = `userProfiles/${uid}/playlists`;
  try {
    const [gSnap, vSnap, pSnap] = await Promise.all([
      getDocs(query(collection(db, 'userProfiles', uid, 'customGames'), where('uid', '==', uid))),
      getDocs(query(collection(db, 'userProfiles', uid, 'videos'), where('uid', '==', uid))),
      getDocs(query(collection(db, 'userProfiles', uid, 'playlists'), where('uid', '==', uid))),
    ]);
    return {
      customGames: gSnap.docs.map((d) => d.data()),
      videos: vSnap.docs.map((d) => d.data()),
      playlists: pSnap.docs.map((d) => d.data()),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `${gamesPath} | ${videosPath} | ${playlistsPath}`);
    return { customGames: [], videos: [], playlists: [] };
  }
}

export async function saveUserCustomGame(uid, game) {
  if (!uid || !game || game.htmlDoc) return;
  const safeId = normalizeDocId(game.id, 'custom');
  const path = `userProfiles/${uid}/customGames/${safeId}`;
  const payload = {
    id: safeId,
    uid,
    title: clipStr(game.title || 'Custom Game', 120) || 'Custom Game',
    category: clipStr(game.category || 'Arcade', 60) || 'Arcade',
    repo: clipStr(game.repo || 'User Iframe', 160),
    year: clipStr(game.year || String(new Date().getFullYear()), 16),
    src: clipStr(game.src || '', 1000),
    iframe: clipStr(game.iframe || '', 1500),
    poster: clipStr(game.poster || '', 1000),
    controls: clipStr(game.controls || 'Custom iframe game', 240),
    description: clipStr(game.description || '', 500),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'userProfiles', uid, 'customGames', safeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteUserCustomGame(uid, gameId) {
  if (!uid || !gameId) return;
  const safeId = normalizeDocId(gameId);
  const path = `userProfiles/${uid}/customGames/${safeId}`;
  try {
    await deleteDoc(doc(db, 'userProfiles', uid, 'customGames', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveUserVideo(uid, video) {
  if (!uid || !video || !video.youtubeId) return;
  const safeId = normalizeDocId(video.id, 'vid');
  const path = `userProfiles/${uid}/videos/${safeId}`;
  const payload = {
    id: safeId,
    uid,
    title: clipStr(video.title || 'YouTube Video', 140) || 'YouTube Video',
    youtubeId: clipStr(video.youtubeId, 32),
    channel: clipStr(video.channel || 'Visitor Link', 80),
    duration: clipStr(video.duration || 'YouTube', 24),
    category: clipStr(video.category || 'Custom', 60),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'userProfiles', uid, 'videos', safeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteUserVideo(uid, videoId) {
  if (!uid || !videoId) return;
  const safeId = normalizeDocId(videoId);
  const path = `userProfiles/${uid}/videos/${safeId}`;
  try {
    await deleteDoc(doc(db, 'userProfiles', uid, 'videos', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveUserPlaylist(uid, playlist) {
  if (!uid || !playlist) return;
  const safeId = normalizeDocId(playlist.id, 'pl');
  const path = `userProfiles/${uid}/playlists/${safeId}`;
  const payload = {
    id: safeId,
    uid,
    name: clipStr(playlist.name || 'Playlist', 100) || 'Playlist',
    description: clipStr(playlist.description || 'Custom playlist', 240),
    videoIds: sanitizeStringArray(playlist.videoIds || [], 200, 128),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'userProfiles', uid, 'playlists', safeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteUserPlaylist(uid, playlistId) {
  if (!uid || !playlistId) return;
  const safeId = normalizeDocId(playlistId);
  const path = `userProfiles/${uid}/playlists/${safeId}`;
  try {
    await deleteDoc(doc(db, 'userProfiles', uid, 'playlists', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ==========================================
// Public Global Catalog Subscriptions
// ==========================================

export function subscribeGlobalSiteConfig(onData) {
  const path = 'siteConfig/global';
  return onSnapshot(
    doc(db, 'siteConfig', 'global'),
    (snap) => {
      onData(snap.exists() ? snap.data() : null);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export function subscribeGameOverrides(isAdminUser, onData) {
  const path = 'gameOverrides';
  const targetRef = isAdminUser
    ? collection(db, 'gameOverrides')
    : query(collection(db, 'gameOverrides'), where('published', '==', true));

  return onSnapshot(
    targetRef,
    (snap) => {
      onData(snap.docs.map((d) => d.data()));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeEmulatorOverrides(isAdminUser, onData) {
  const path = 'emulatorOverrides';
  const targetRef = isAdminUser
    ? collection(db, 'emulatorOverrides')
    : query(collection(db, 'emulatorOverrides'), where('published', '==', true));

  return onSnapshot(
    targetRef,
    (snap) => {
      onData(snap.docs.map((d) => d.data()));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

// ==========================================
// Owner-Only Dev Studio Global Writes
// ==========================================

export async function saveGlobalSiteConfig(config) {
  const user = auth.currentUser;
  if (!isOwnerAccount(user)) {
    throw new Error('Only the verified site owner can update global site configuration.');
  }
  const path = 'siteConfig/global';
  const payload = {
    siteName: clipStr(config.siteName || 'RetroVault', 80) || 'RetroVault',
    tagline: clipStr(config.tagline || '', 180),
    announcementText: clipStr(config.announcementText || '', 300),
    announcementEnabled: Boolean(config.announcementEnabled),
    defaultTheme: ['dark', 'light', 'win98'].includes(config.defaultTheme) ? config.defaultTheme : 'dark',
    defaultProxyHome: clipStr(config.defaultProxyHome || 'https://www.bing.com/', 500),
    featuredGameId: clipStr(config.featuredGameId || '', 128),
    hiddenGameIds: sanitizeStringArray(config.hiddenGameIds || [], 150, 128),
    hiddenEmulatorIds: sanitizeStringArray(config.hiddenEmulatorIds || [], 150, 128),
    disclaimerText: clipStr(
      config.disclaimerText ||
        'Disclaimer: This website was created with the use of AI for educational and entertainment purposes only and is not done to cause any harm.',
      400
    ),
    updatedAt: serverTimestamp(),
    updatedBy: user.uid,
  };
  try {
    await setDoc(doc(db, 'siteConfig', 'global'), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveGameOverride(entry) {
  const user = auth.currentUser;
  if (!isOwnerAccount(user)) {
    throw new Error('Only the verified site owner can edit global game entries.');
  }
  const safeId = normalizeDocId(entry.id, 'game');
  const path = `gameOverrides/${safeId}`;
  const srcVal = clipStr(entry.src || '', 1000);
  const titleVal = clipStr(entry.title || 'Untitled Game', 120) || 'Untitled Game';
  const payload = {
    id: safeId,
    catalog: ['games', 'fnf', 'fnaf'].includes(entry.catalog) ? entry.catalog : 'games',
    mode: entry.mode === 'custom' ? 'custom' : 'override',
    published: entry.published !== false,
    hidden: Boolean(entry.hidden),
    featured: Boolean(entry.featured),
    title: titleVal,
    category: clipStr(entry.category || 'Arcade', 60) || 'Arcade',
    repo: clipStr(entry.repo || 'RetroVault Global', 160),
    year: clipStr(entry.year || String(new Date().getFullYear()), 16),
    src: srcVal,
    iframe:
      clipStr(entry.iframe || '', 1500) ||
      (srcVal ? `<iframe src="${srcVal}" title="${titleVal.replace(/"/g, '')}" allowfullscreen loading="lazy"></iframe>` : ''),
    poster: clipStr(entry.poster || '', 1000),
    controls: clipStr(entry.controls || 'Keyboard / Mouse', 240),
    description: clipStr(entry.description || '', 500),
    updatedAt: serverTimestamp(),
    updatedBy: user.uid,
  };
  try {
    await setDoc(doc(db, 'gameOverrides', safeId), payload);
    return safeId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
    return safeId;
  }
}

export async function deleteGameOverride(gameId) {
  const user = auth.currentUser;
  if (!isOwnerAccount(user)) {
    throw new Error('Only the verified site owner can remove global overrides.');
  }
  const safeId = normalizeDocId(gameId);
  const path = `gameOverrides/${safeId}`;
  try {
    await deleteDoc(doc(db, 'gameOverrides', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveEmulatorOverride(entry) {
  const user = auth.currentUser;
  if (!isOwnerAccount(user)) {
    throw new Error('Only the verified site owner can edit global emulator games.');
  }
  const safeId = normalizeDocId(entry.id, 'rom');
  const safeSystemId = normalizeDocId(entry.systemId || 'nes', 'nes').slice(0, 40);
  const path = `emulatorOverrides/${safeId}`;
  const payload = {
    id: safeId,
    systemId: safeSystemId,
    mode: entry.mode === 'custom' ? 'custom' : 'override',
    published: entry.published !== false,
    hidden: Boolean(entry.hidden),
    title: clipStr(entry.title || 'Untitled ROM', 120) || 'Untitled ROM',
    genre: clipStr(entry.genre || 'Homebrew', 60) || 'Homebrew',
    core: clipStr(entry.core || 'nes', 40) || 'nes',
    url: clipStr(entry.url || '', 1000),
    patchUrl: clipStr(entry.patchUrl || '', 1000),
    baseRomHint: clipStr(entry.baseRomHint || '', 120),
    poster: clipStr(entry.poster || '', 1000),
    description: clipStr(entry.description || '', 500),
    updatedAt: serverTimestamp(),
    updatedBy: user.uid,
  };
  try {
    await setDoc(doc(db, 'emulatorOverrides', safeId), payload);
    return safeId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
    return safeId;
  }
}

export async function deleteEmulatorOverride(romId) {
  const user = auth.currentUser;
  if (!isOwnerAccount(user)) {
    throw new Error('Only the verified site owner can remove global emulator overrides.');
  }
  const safeId = normalizeDocId(romId);
  const path = `emulatorOverrides/${safeId}`;
  try {
    await deleteDoc(doc(db, 'emulatorOverrides', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
