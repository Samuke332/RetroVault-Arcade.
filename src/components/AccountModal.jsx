import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  Heart,
  LogIn,
  LogOut,
  Shield,
  Sparkles,
  User,
  Wrench,
  X,
} from 'lucide-react';
import { playUiSound } from '../utils/storage.js';

export default function AccountModal({
  open,
  onClose,
  user,
  profile,
  isOwner,
  authLoading,
  onSignIn,
  onSignOut,
  onSaveProfile,
  onOpenDevTab,
  stats,
  settings,
}) {
  const [displayName, setDisplayName] = useState('');
  const [gamerTag, setGamerTag] = useState('');
  const [bio, setBio] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!open) return;
    setDisplayName(profile?.displayName || user?.displayName || '');
    setGamerTag(profile?.gamerTag || '');
    setBio(profile?.bio || '');
    setNotice('');
    setErrorMsg('');
  }, [open, profile, user]);

  if (!open) return null;

  async function handleGoogleLogin() {
    setErrorMsg('');
    setNotice('');
    try {
      await onSignIn();
      playUiSound(settings.soundFx, 'launch');
      setNotice('Signed in and cloud vault synced.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Sign-in was cancelled or failed.');
    }
  }

  async function handleProfileSubmit(e) {
    e.preventDefault();
    setErrorMsg('');
    setNotice('');
    if (!displayName.trim()) {
      setErrorMsg('Display name cannot be empty.');
      return;
    }
    setSaving(true);
    try {
      await onSaveProfile({
        displayName: displayName.trim(),
        gamerTag: gamerTag.trim(),
        bio: bio.trim(),
      });
      playUiSound(settings.soundFx, 'launch');
      setNotice('Account profile saved to cloud.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update profile.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
      <div className="win98-surface w-full max-w-lg overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="win98-titlebar flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <User className="h-4 w-4 text-amber-500" />
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {user ? 'RetroVault Account & Cloud Sync' : 'Sign In to RetroVault'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="win98-button rounded p-1 text-slate-500 hover:text-slate-900 dark:text-slate-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 p-5">
          {!user ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                <div className="flex items-start gap-3">
                  <Cloud className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
                  <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                    <p className="font-semibold text-slate-900 dark:text-white">
                      Sync your personal arcade across any Chromebook or desktop
                    </p>
                    <p>
                      Sign in with Google to save favorites, custom GitHub HTML games, YouTube
                      playlists, tab cloak rules, and boss-key preferences to your private cloud
                      account.
                    </p>
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={authLoading}
                onClick={handleGoogleLogin}
                className="win98-button flex w-full items-center justify-center gap-2.5 rounded-lg bg-amber-600 px-4 py-3 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
              >
                <LogIn className="h-4 w-4" />
                {authLoading ? 'Connecting...' : 'Sign In with Google'}
              </button>
            </div>
          ) : (
            <>
              {/* Account Header Card */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                <div className="flex items-center gap-3 min-w-0">
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || 'Account avatar'}
                      referrerPolicy="no-referrer"
                      className="h-11 w-11 rounded-full border border-slate-300 object-cover dark:border-slate-700"
                    />
                  ) : (
                    <div className="flex h-11 w-11 items-center justify-center rounded-full bg-amber-600 text-sm font-bold text-white">
                      {(displayName || user.email || 'R').slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-display text-sm font-semibold text-slate-900 dark:text-white">
                        {profile?.displayName || user.displayName || 'Retro Player'}
                      </span>
                      {isOwner ? (
                        <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                          <Shield className="h-3 w-3" />
                          Site Dev
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                          <Sparkles className="h-3 w-3" />
                          Synced
                        </span>
                      )}
                    </div>
                    <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {user.email}
                    </div>
                  </div>
                </div>

                {isOwner ? (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenDevTab();
                    }}
                    className="win98-button inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-600 dark:bg-amber-600"
                  >
                    <Wrench className="h-3.5 w-3.5" />
                    Open Dev Tab
                  </button>
                ) : null}
              </div>

              {/* Cloud Sync Summary */}
              <div className="grid grid-cols-4 gap-2 text-center">
                {[
                  { label: 'Favorites', value: stats.favorites, icon: Heart },
                  { label: 'Custom Games', value: stats.customGames },
                  { label: 'Videos', value: stats.videos },
                  { label: 'Playlists', value: stats.playlists },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="win98-inset rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 dark:border-slate-800 dark:bg-slate-950"
                  >
                    <div className="font-mono text-base font-bold text-slate-900 dark:text-white">
                      {stat.value}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{stat.label}</div>
                  </div>
                ))}
              </div>

              {/* Editable Profile Form */}
              <form onSubmit={handleProfileSubmit} className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Display Name
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Gamer Tag
                    </label>
                    <input
                      type="text"
                      maxLength={40}
                      value={gamerTag}
                      onChange={(e) => setGamerTag(e.target.value)}
                      placeholder="e.g. RetroAce64"
                      className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Profile Bio
                  </label>
                  <input
                    type="text"
                    maxLength={240}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Speedrunning SM64 & rhythm charts..."
                    className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="win98-button inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign Out
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="win98-button inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {saving ? 'Saving...' : 'Save Account Profile'}
                  </button>
                </div>
              </form>
            </>
          )}

          {notice ? (
            <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">{notice}</p>
          ) : null}
          {errorMsg ? (
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{errorMsg}</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
