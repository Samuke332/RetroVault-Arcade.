import {
  Cloud,
  Download,
  EyeOff,
  LogIn,
  RotateCcw,
  Shield,
  Sliders,
  Upload,
  User,
} from 'lucide-react';

const CLOAK_PRESETS = [
  { id: 'default', label: 'RetroVault Arcade (Default)', title: 'RetroVault Arcade — Unblocked Games, Consoles & Proxy' },
  { id: 'docs', label: 'Google Docs', title: 'Untitled document - Google Docs' },
  { id: 'classroom', label: 'Google Classroom', title: 'Home - Classroom' },
  { id: 'drive', label: 'Google Drive', title: 'My Drive - Google Drive' },
  { id: 'canvas', label: 'Canvas LMS', title: 'Dashboard - Canvas' },
  { id: 'desmos', label: 'Desmos Calculator', title: 'Desmos | Graphing Calculator' },
  { id: 'wikipedia', label: 'Wikipedia', title: 'Wikipedia, the free encyclopedia' },
  { id: 'custom', label: 'Custom Tab Title...', title: '' },
];

const PANIC_URLS = [
  { label: 'Google Classroom', url: 'https://classroom.google.com' },
  { label: 'Google Docs', url: 'https://docs.google.com' },
  { label: 'Khan Academy', url: 'https://www.khanacademy.org' },
  { label: 'Desmos Graphing', url: 'https://www.desmos.com/calculator' },
];

export default function SettingsView({
  settings,
  onUpdateSettings,
  onExportVault,
  onImportVault,
  onResetVault,
  onTriggerPanic,
  user,
  profile,
  isOwner,
  onOpenAccount,
}) {
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          Site, Unblocked Stealth &amp; Account Settings
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
          Manage your cloud account, visual theme, tab cloak &amp; favicon, panic boss key, proxy
          defaults, emulator preferences, and vault backups.
        </p>
      </div>

      {/* Account & Cloud Sync Section */}
      <section className="win98-surface rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {user?.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'Account avatar'}
                referrerPolicy="no-referrer"
                className="h-11 w-11 rounded-full border border-slate-300 object-cover dark:border-slate-700"
              />
            ) : (
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-amber-600/15 text-amber-600 dark:text-amber-400">
                <User className="h-5 w-5" />
              </div>
            )}
            <div>
              <h2 className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-white">
                {user ? profile?.displayName || user.displayName || 'Signed-in Account' : 'Account & Cloud Sync'}
                {isOwner ? (
                  <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                    <Shield className="h-3 w-3" />
                    Owner Dev
                  </span>
                ) : null}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {user
                  ? `Signed in as ${user.email} · Favorites, playlists, custom games & preferences auto-sync.`
                  : 'Sign in with Google to save favorites, custom HTML5 games, playlists, and stealth preferences across devices.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenAccount}
            className="win98-button inline-flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 whitespace-nowrap"
          >
            {user ? <Cloud className="h-4 w-4" /> : <LogIn className="h-4 w-4" />}
            {user ? 'Manage Account & Profile' : 'Sign In / Create Account'}
          </button>
        </div>
      </section>

      {/* Theme Selector */}
      <section className="win98-surface rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
          Visual Theme
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Switch cleanly between Daylight, Dark Slate, or Windows 98 Classic desktop styling.
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {[
            { id: 'light', title: 'Retro Daylight', desc: 'Clean off-white canvas with warm amber accents' },
            { id: 'dark', title: 'Dark Slate', desc: 'Deep low-glare obsidian surfaces for night play' },
            { id: 'win98', title: 'Windows 98 Classic', desc: 'Teal desktop, silver 3D bevels, and navy titlebars' },
          ].map((opt) => {
            const active = settings.theme === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdateSettings({ theme: opt.id })}
                className={`win98-button rounded-xl border p-4 text-left transition-colors ${
                  active
                    ? 'win98-button-active border-amber-500 bg-amber-50/70 dark:bg-amber-950/30'
                    : 'border-slate-200 bg-slate-50 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950'
                }`}
              >
                <div className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  {opt.title}
                </div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{opt.desc}</div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Unblocked Stealth: Tab Cloak & Boss Panic Key */}
      <section className="win98-surface space-y-5 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-white">
              <EyeOff className="h-4 w-4 text-amber-500" />
              Unblocked Stealth: Tab Cloak &amp; Panic Key
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Disguise browser tab titles and favicons, guard against accidental tab closes, or trigger an instant Boss Key cloak.
            </p>
          </div>
          <button
            type="button"
            onClick={onTriggerPanic}
            className="win98-button rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:border-amber-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            Test Panic Cloak Now
          </button>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Tab Title &amp; Favicon Cloak
            </label>
            <select
              value={settings.tabCloak}
              onChange={(e) => onUpdateSettings({ tabCloak: e.target.value })}
              className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              {CLOAK_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          {settings.tabCloak === 'custom' ? (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Custom Browser Tab Title
              </label>
              <input
                type="text"
                maxLength={120}
                value={settings.customCloakTitle || ''}
                onChange={(e) => onUpdateSettings({ customCloakTitle: e.target.value })}
                placeholder="e.g. AP Biology Study Guide - Google Docs"
                className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
          ) : (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Panic / Boss Key Action
              </label>
              <select
                value={settings.panicMode || 'decoy'}
                onChange={(e) => onUpdateSettings({ panicMode: e.target.value })}
                className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              >
                <option value="decoy">Instant Fake Study Notes Screen (1-Key Toggle)</option>
                <option value="redirect">Redirect Tab Immediately to Safe URL</option>
              </select>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Panic Shortcut Key
            </label>
            <select
              value={settings.panicKey || 'Backquote'}
              onChange={(e) => onUpdateSettings({ panicKey: e.target.value })}
              className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option value="Backquote">Backtick / Tilde (`)</option>
              <option value="Backslash">Backslash (\)</option>
              <option value="F9">Function Key (F9)</option>
              <option value="Escape">Escape Key (Esc)</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Panic Redirect Destination URL
            </label>
            <input
              type="url"
              value={settings.panicUrl || 'https://classroom.google.com'}
              onChange={(e) => onUpdateSettings({ panicUrl: e.target.value })}
              placeholder="https://classroom.google.com"
              className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {PANIC_URLS.map((item) => (
                <button
                  key={item.url}
                  type="button"
                  onClick={() => onUpdateSettings({ panicUrl: item.url })}
                  className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:border-amber-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5 dark:border-slate-800">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
              Enable Panic / Boss Key Shortcut
            </span>
            <input
              type="checkbox"
              checked={Boolean(settings.panicEnabled)}
              onChange={(e) => onUpdateSettings({ panicEnabled: e.target.checked })}
              className="h-4 w-4 accent-amber-600"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5 dark:border-slate-800">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
              Confirm Before Closing Browser Tab
            </span>
            <input
              type="checkbox"
              checked={Boolean(settings.preventAccidentalClose)}
              onChange={(e) => onUpdateSettings({ preventAccidentalClose: e.target.checked })}
              className="h-4 w-4 accent-amber-600"
            />
          </label>
        </div>
      </section>

      {/* Gameplay, Proxy & Performance Controls */}
      <section className="win98-surface space-y-5 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-white">
          <Sliders className="h-4 w-4 text-amber-500" />
          Gameplay, Proxy, Performance &amp; Emulator Preferences
        </h2>

        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Default HTML5 Game Launch Mode
            </label>
            <select
              value={settings.proxyMode}
              onChange={(e) => onUpdateSettings({ proxyMode: e.target.value })}
              className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option value="auto">Direct GitHub Embed (with Proxy toggle)</option>
              <option value="always">Always Route External Games Through Server Proxy</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Inbuilt Proxy Default Search Engine
            </label>
            <select
              value={settings.searchEngine || 'bing'}
              onChange={(e) => onUpdateSettings({ searchEngine: e.target.value })}
              className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option value="bing">Bing Search (Default)</option>
              <option value="duckduckgo">DuckDuckGo Lite</option>
              <option value="wikipedia">Wikipedia Search</option>
              <option value="archive">Internet Archive</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Emulator Fast-Forward Speed
            </label>
            <select
              value={settings.ffSpeed}
              onChange={(e) => onUpdateSettings({ ffSpeed: Number(e.target.value) })}
              className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option value={2}>2x Speed (Recommended)</option>
              <option value={3}>3x Speed</option>
              <option value={4}>4x Turbo Speed</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Default Landing Tab on Open
            </label>
            <select
              value={settings.defaultTab || 'games'}
              onChange={(e) => onUpdateSettings({ defaultTab: e.target.value })}
              className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            >
              <option value="games">Games Vault</option>
              <option value="fnf">Friday Night Funkin&apos;</option>
              <option value="fnaf">FNaF &amp; Frickbear&apos;s</option>
              <option value="emulators">Console Emulators</option>
              <option value="videos">Videos &amp; Playlists</option>
              <option value="browser">Web Proxy Browser</option>
            </select>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5 dark:border-slate-800">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
              Auto-Fullscreen Games
            </span>
            <input
              type="checkbox"
              checked={Boolean(settings.autoFullscreen)}
              onChange={(e) => onUpdateSettings({ autoFullscreen: e.target.checked })}
              className="h-4 w-4 accent-amber-600"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5 dark:border-slate-800">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
              Compact Card Grid
            </span>
            <input
              type="checkbox"
              checked={Boolean(settings.compactGrid)}
              onChange={(e) => onUpdateSettings({ compactGrid: e.target.checked })}
              className="h-4 w-4 accent-amber-600"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5 dark:border-slate-800">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
              Low-Spec Reduced Motion
            </span>
            <input
              type="checkbox"
              checked={Boolean(settings.reduceMotion)}
              onChange={(e) => onUpdateSettings({ reduceMotion: e.target.checked })}
              className="h-4 w-4 accent-amber-600"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5 dark:border-slate-800">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
              CRT Scanline Overlay
            </span>
            <input
              type="checkbox"
              checked={Boolean(settings.crtOverlay)}
              onChange={(e) => onUpdateSettings({ crtOverlay: e.target.checked })}
              className="h-4 w-4 accent-amber-600"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5 dark:border-slate-800">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
              Retro UI Click &amp; Boot Chimes
            </span>
            <input
              type="checkbox"
              checked={Boolean(settings.soundFx)}
              onChange={(e) => onUpdateSettings({ soundFx: e.target.checked })}
              className="h-4 w-4 accent-amber-600"
            />
          </label>
        </div>
      </section>

      {/* Vault Backup & Reset */}
      <section className="win98-surface rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
          Backup &amp; Saved Data
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Export your custom iframe games, YouTube playlists, and preferences into one portable JSON file.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onExportVault}
            className="win98-button inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-amber-600 dark:hover:bg-amber-500"
          >
            <Download className="h-4 w-4" />
            Export Full Vault Backup
          </button>

          <label className="win98-button inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
            <Upload className="h-4 w-4" />
            Restore Backup JSON
            <input type="file" accept=".json,application/json" onChange={onImportVault} className="hidden" />
          </label>

          <button
            type="button"
            onClick={onResetVault}
            className="win98-button inline-flex items-center gap-2 rounded-lg border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300"
          >
            <RotateCcw className="h-4 w-4" />
            Reset Custom Data
          </button>
        </div>
      </section>
    </div>
  );
}
