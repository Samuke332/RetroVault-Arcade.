import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Eye,
  EyeOff,
  Gamepad2,
  Globe,
  Image as ImageIcon,
  Plus,
  RotateCcw,
  Save,
  Search,
  Shield,
  Sparkles,
  Trash2,
} from 'lucide-react';
import ArtworkPoster from './ArtworkPoster.jsx';
import {
  deleteEmulatorOverride,
  deleteGameOverride,
  isOwnerAccount,
  normalizeDocId,
  saveEmulatorOverride,
  saveGameOverride,
  saveGlobalSiteConfig,
} from '../firebase.js';
import { parseIframeSnippet, playUiSound } from '../utils/storage.js';

const PRESET_POSTERS = [
  { label: 'Arcade Vault', url: '/src/assets/images/hero_arcade_vault_1796340311108.jpg' },
  { label: 'Space Shooter', url: '/src/assets/images/poster_space_shooter_1796344373531.jpg' },
  { label: 'Neon Maze', url: '/src/assets/images/poster_neon_maze_1796344374247.jpg' },
  { label: 'Retro Tetris', url: '/src/assets/images/poster_retro_tetris_puzzle_1796340310565.jpg' },
  { label: 'FNF Stage', url: '/src/assets/images/poster_friday_funkin_1796340311080.jpg' },
  { label: "Frickbear's 3", url: '/src/assets/images/poster_frickbears_three_1796340310855.jpg' },
  { label: 'FNaF Security', url: '/src/assets/images/poster_fnaf_collection_1796340311566.jpg' },
  { label: 'Consoles', url: '/src/assets/images/poster_console_emulation_1796340310536.jpg' },
];

const DEFAULT_CORE_BY_SYSTEM = {
  nes: 'nes',
  snes: 'snes',
  gb: 'gb',
  gba: 'gba',
  nds: 'nds',
  n64: 'n64',
  segaMD: 'segaMD',
  segaMS: 'segaMS',
  atari2600: 'atari2600',
  psx: 'psx',
  psp: 'psp',
  switch: 'switch-nro',
  'pokemon-hacks': 'gba',
};

export default function DevPanel({
  user,
  baseGames,
  baseFnf,
  baseFnaf,
  baseSystems,
  gameOverrides,
  emulatorOverrides,
  siteConfig,
  settings,
}) {
  const ownerVerified = isOwnerAccount(user);
  const [devSection, setDevSection] = useState('games');
  const [catalogFilter, setCatalogFilter] = useState('games');
  const [search, setSearch] = useState('');
  const [editingGame, setEditingGame] = useState(null);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Emulator Editor state
  const [selectedSystemId, setSelectedSystemId] = useState(baseSystems[0]?.id || 'nes');
  const [romSearch, setRomSearch] = useState('');
  const [editingRom, setEditingRom] = useState(null);

  // Global Site Config state
  const [siteName, setSiteName] = useState(siteConfig?.siteName || 'RetroVault');
  const [tagline, setTagline] = useState(siteConfig?.tagline || '');
  const [announcementEnabled, setAnnouncementEnabled] = useState(
    Boolean(siteConfig?.announcementEnabled)
  );
  const [announcementText, setAnnouncementText] = useState(siteConfig?.announcementText || '');
  const [defaultTheme, setDefaultTheme] = useState(siteConfig?.defaultTheme || 'dark');
  const [defaultProxyHome, setDefaultProxyHome] = useState(
    siteConfig?.defaultProxyHome || 'https://www.bing.com/'
  );
  const [featuredGameId, setFeaturedGameId] = useState(siteConfig?.featuredGameId || '');
  const [disclaimerText, setDisclaimerText] = useState(
    siteConfig?.disclaimerText ||
      'Disclaimer: This website was created with the use of AI for educational and entertainment purposes only and is not done to cause any harm.'
  );

  const overrideMap = useMemo(() => {
    const map = new Map();
    gameOverrides.forEach((o) => {
      if (o && o.id) map.set(o.id, o);
    });
    return map;
  }, [gameOverrides]);

  const emulatorOverrideMap = useMemo(() => {
    const map = new Map();
    emulatorOverrides.forEach((o) => {
      if (o && o.id) map.set(o.id, o);
    });
    return map;
  }, [emulatorOverrides]);

  const mergedCatalogGames = useMemo(() => {
    const baseList =
      catalogFilter === 'fnf'
        ? baseFnf
        : catalogFilter === 'fnaf'
          ? baseFnaf
          : baseGames;

    const merged = baseList.map((g) => {
      const ov = overrideMap.get(g.id);
      return ov
        ? { ...g, ...ov, catalog: catalogFilter, hasOverride: true, isCustomGlobal: ov.mode === 'custom' }
        : { ...g, catalog: catalogFilter, hidden: false, published: true, hasOverride: false, isCustomGlobal: false };
    });

    const baseIds = new Set(baseList.map((g) => g.id));
    gameOverrides
      .filter((o) => o && o.catalog === catalogFilter && o.mode === 'custom' && !baseIds.has(o.id))
      .forEach((o) => {
        merged.unshift({ ...o, hasOverride: true, isCustomGlobal: true });
      });

    const q = search.trim().toLowerCase();
    if (!q) return merged;
    return merged.filter((g) =>
      `${g.title} ${g.category} ${g.repo} ${g.description}`.toLowerCase().includes(q)
    );
  }, [catalogFilter, baseGames, baseFnf, baseFnaf, overrideMap, gameOverrides, search]);

  const currentSystemObj = useMemo(
    () => baseSystems.find((s) => s.id === selectedSystemId) || baseSystems[0],
    [baseSystems, selectedSystemId]
  );

  const mergedSystemRoms = useMemo(() => {
    if (!currentSystemObj) return [];
    const baseList = currentSystemObj.games.map((r) => {
      const ov = emulatorOverrideMap.get(r.id);
      return ov
        ? { ...r, ...ov, systemId: currentSystemObj.id, hasOverride: true, isCustomGlobal: ov.mode === 'custom' }
        : {
            ...r,
            systemId: currentSystemObj.id,
            hidden: false,
            published: true,
            hasOverride: false,
            isCustomGlobal: false,
          };
    });

    const baseIds = new Set(currentSystemObj.games.map((r) => r.id));
    emulatorOverrides
      .filter((o) => o && o.systemId === currentSystemObj.id && o.mode === 'custom' && !baseIds.has(o.id))
      .forEach((o) => {
        baseList.unshift({ ...o, hasOverride: true, isCustomGlobal: true });
      });

    const q = romSearch.trim().toLowerCase();
    if (!q) return baseList;
    return baseList.filter((r) =>
      `${r.title} ${r.genre} ${r.description}`.toLowerCase().includes(q)
    );
  }, [currentSystemObj, emulatorOverrideMap, emulatorOverrides, romSearch]);

  if (!ownerVerified) {
    return (
      <div className="win98-surface mx-auto max-w-xl rounded-xl border border-rose-300 bg-white p-8 text-center dark:border-rose-900/50 dark:bg-slate-900">
        <Shield className="mx-auto h-10 w-10 text-rose-500" />
        <h1 className="mt-3 font-display text-xl font-bold text-slate-900 dark:text-white">
          Restricted Developer Workspace
        </h1>
        <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
          This Dev Studio tab is locked exclusively to the verified site owner account.
        </p>
      </div>
    );
  }

  function startNewGame() {
    const defaultCategory =
      catalogFilter === 'fnf'
        ? 'Kade Engine'
        : catalogFilter === 'fnaf'
          ? 'Classic FNaF (1–4)'
          : 'Arcade';
    setEditingGame({
      isNew: true,
      id: `dev-game-${Date.now()}`,
      catalog: catalogFilter,
      mode: 'custom',
      published: true,
      hidden: false,
      featured: false,
      title: '',
      category: defaultCategory,
      repo: '',
      year: String(new Date().getFullYear()),
      src: '',
      poster: PRESET_POSTERS[0].url,
      controls: 'Arrow keys or WASD',
      description: '',
    });
    setStatusMsg('');
    setErrorMsg('');
  }

  function startNewRom() {
    setEditingRom({
      isNew: true,
      id: `dev-rom-${Date.now()}`,
      systemId: selectedSystemId,
      mode: 'custom',
      published: true,
      hidden: false,
      title: '',
      genre: selectedSystemId === 'pokemon-hacks' ? 'ROM Hack' : 'Action',
      core: DEFAULT_CORE_BY_SYSTEM[selectedSystemId] || 'nes',
      url: '',
      patchUrl: '',
      baseRomHint: '',
      poster: PRESET_POSTERS[7].url,
      description: '',
    });
    setStatusMsg('');
    setErrorMsg('');
  }

  async function handleSaveGameSubmit(e) {
    e.preventDefault();
    if (!editingGame) return;
    setErrorMsg('');
    setStatusMsg('');
    if (!editingGame.title?.trim()) {
      setErrorMsg('Game title is required.');
      return;
    }
    const parsedSrc = parseIframeSnippet(editingGame.src || '');
    const finalSrc = parsedSrc.src || editingGame.src?.trim() || '';
    if (!finalSrc && editingGame.mode === 'custom') {
      setErrorMsg('Provide a valid HTTPS URL, GitHub .html URL, or <iframe> snippet.');
      return;
    }
    setSaving(true);
    try {
      await saveGameOverride({
        ...editingGame,
        src: finalSrc,
        iframe:
          parsedSrc.iframe ||
          `<iframe src="${finalSrc}" title="${editingGame.title.replace(/"/g, '')}" allowfullscreen loading="lazy"></iframe>`,
      });
      playUiSound(settings.soundFx, 'launch');
      setStatusMsg(`Saved "${editingGame.title}" globally for all visitors.`);
      setEditingGame(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save game override.');
    } finally {
      setSaving(false);
    }
  }

  async function handleRevertGame(gameId, title) {
    setSaving(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      await deleteGameOverride(gameId);
      setStatusMsg(`Reverted "${title}" to bundled defaults.`);
      if (editingGame?.id === gameId) setEditingGame(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to revert game override.');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleGameHidden(game) {
    setSaving(true);
    setErrorMsg('');
    try {
      await saveGameOverride({
        ...game,
        mode: game.isCustomGlobal ? 'custom' : 'override',
        published: true,
        hidden: !game.hidden,
      });
      setStatusMsg(
        !game.hidden
          ? `"${game.title}" is now hidden from visitors.`
          : `"${game.title}" is now visible to visitors.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update visibility.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveRomSubmit(e) {
    e.preventDefault();
    if (!editingRom) return;
    setErrorMsg('');
    setStatusMsg('');
    if (!editingRom.title?.trim()) {
      setErrorMsg('ROM title is required.');
      return;
    }
    setSaving(true);
    try {
      await saveEmulatorOverride(editingRom);
      playUiSound(settings.soundFx, 'launch');
      setStatusMsg(`Saved emulator title "${editingRom.title}" globally for all visitors.`);
      setEditingRom(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save emulator override.');
    } finally {
      setSaving(false);
    }
  }

  async function handleRevertRom(romId, title) {
    setSaving(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      await deleteEmulatorOverride(romId);
      setStatusMsg(`Reverted "${title}" to bundled defaults.`);
      if (editingRom?.id === romId) setEditingRom(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to revert ROM override.');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleRomHidden(rom) {
    setSaving(true);
    setErrorMsg('');
    try {
      await saveEmulatorOverride({
        ...rom,
        systemId: currentSystemObj.id,
        mode: rom.isCustomGlobal ? 'custom' : 'override',
        published: true,
        hidden: !rom.hidden,
      });
      setStatusMsg(
        !rom.hidden
          ? `"${rom.title}" hidden from visitors.`
          : `"${rom.title}" restored for visitors.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update ROM visibility.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveGlobalSite(e) {
    e.preventDefault();
    setSaving(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      await saveGlobalSiteConfig({
        siteName,
        tagline,
        announcementEnabled,
        announcementText,
        defaultTheme,
        defaultProxyHome,
        featuredGameId,
        hiddenGameIds: siteConfig?.hiddenGameIds || [],
        hiddenEmulatorIds: siteConfig?.hiddenEmulatorIds || [],
        disclaimerText,
      });
      playUiSound(settings.soundFx, 'launch');
      setStatusMsg('Global site defaults & announcement published to all visitors.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to publish global settings.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Dev Studio Header */}
      <section className="win98-surface rounded-xl border border-amber-500/40 bg-white p-6 dark:border-amber-500/30 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
              <Shield className="h-3.5 w-3.5" />
              Owner-Only Dev Studio · Verified ({user.email})
            </div>
            <h1 className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-white">
              Global Arcade Content &amp; Catalog Editor
            </h1>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              Changes published here persist in Cloud Firestore and automatically load for all future
              visitors across Games, FNF, FNaF, Emulators, and site defaults.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            {[
              { id: 'games', label: 'HTML5 Games', icon: Gamepad2 },
              { id: 'emulators', label: 'Emulator ROMs', icon: Cpu },
              { id: 'global', label: 'Site & Announcements', icon: Globe },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = devSection === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setDevSection(tab.id);
                    setStatusMsg('');
                    setErrorMsg('');
                  }}
                  className={`win98-button inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition-colors ${
                    active
                      ? 'win98-button-active bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-amber-400'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {statusMsg ? (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {statusMsg}
          </div>
        ) : null}
        {errorMsg ? (
          <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-700 dark:text-rose-300">
            {errorMsg}
          </div>
        ) : null}
      </section>

      {/* SECTION 1: HTML5 Games / FNF / FNaF Editor */}
      {devSection === 'games' ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <div className="win98-surface rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                  {[
                    { id: 'games', label: 'Games Tab' },
                    { id: 'fnf', label: 'FNF Tab' },
                    { id: 'fnaf', label: 'FNaF Tab' },
                  ].map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setCatalogFilter(cat.id);
                        setEditingGame(null);
                      }}
                      className={`win98-button rounded-md px-3 py-1.5 text-xs font-medium ${
                        catalogFilter === cat.id
                          ? 'win98-button-active bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-amber-400'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={startNewGame}
                  className="win98-button inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Global Game
                </button>
              </div>

              <div className="relative mt-3">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter catalog entries..."
                  className="win98-inset w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div className="mt-4 max-h-[560px] space-y-2 overflow-y-auto pr-1">
                {mergedCatalogGames.map((game) => {
                  const selected = editingGame?.id === game.id;
                  return (
                    <div
                      key={game.id}
                      className={`flex items-center justify-between gap-3 rounded-lg border p-2.5 transition-colors ${
                        selected
                          ? 'border-amber-500 bg-amber-500/10'
                          : 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/60'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setEditingGame({
                            ...game,
                            isNew: false,
                            catalog: catalogFilter,
                            mode: game.isCustomGlobal ? 'custom' : 'override',
                          })
                        }
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <div className="h-12 w-16 shrink-0 overflow-hidden rounded bg-slate-900">
                          <ArtworkPoster
                            src={game.poster}
                            title={game.title}
                            aspectClass="h-full w-full"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                              {game.title}
                            </span>
                            {game.hasOverride ? (
                              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                                {game.isCustomGlobal ? 'Dev Added' : 'Edited'}
                              </span>
                            ) : null}
                            {game.hidden ? (
                              <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-rose-500">
                                Hidden
                              </span>
                            ) : null}
                          </div>
                          <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {game.category} · {game.repo || game.id}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleToggleGameHidden(game)}
                          title={game.hidden ? 'Show to visitors' : 'Hide from visitors'}
                          className="win98-button rounded border border-slate-300 bg-white p-1.5 text-slate-600 hover:text-amber-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                        >
                          {game.hidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                        {game.hasOverride ? (
                          <button
                            type="button"
                            onClick={() => handleRevertGame(game.id, game.title)}
                            title="Revert / Delete Override"
                            className="win98-button rounded border border-rose-300 bg-rose-50 p-1.5 text-rose-600 hover:bg-rose-100 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-400"
                          >
                            {game.isCustomGlobal ? (
                              <Trash2 className="h-3.5 w-3.5" />
                            ) : (
                              <RotateCcw className="h-3.5 w-3.5" />
                            )}
                          </button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right Editor Form */}
          <div className="lg:col-span-5">
            {editingGame ? (
              <form
                onSubmit={handleSaveGameSubmit}
                className="win98-surface space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
                  <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                    {editingGame.isNew ? 'Publish New Global Game' : `Edit "${editingGame.title}"`}
                  </h2>
                  <span className="font-mono text-[11px] text-slate-400">{editingGame.id}</span>
                </div>

                <div className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800">
                  <ArtworkPoster
                    src={editingGame.poster}
                    title={editingGame.title || 'Poster Preview'}
                    subtitle={editingGame.repo}
                    aspectClass="aspect-[16/9]"
                  />
                </div>

                <div>
                  <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <ImageIcon className="h-3.5 w-3.5 text-amber-500" />
                    Poster Image URL
                  </label>
                  <input
                    type="text"
                    value={editingGame.poster || ''}
                    onChange={(e) => setEditingGame({ ...editingGame, poster: e.target.value })}
                    placeholder="https://... or /src/assets/images/..."
                    className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {PRESET_POSTERS.map((p) => (
                      <button
                        key={p.url}
                        type="button"
                        onClick={() => setEditingGame({ ...editingGame, poster: p.url })}
                        className="rounded border border-slate-300 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:border-amber-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Title
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={editingGame.title || ''}
                      onChange={(e) => setEditingGame({ ...editingGame, title: e.target.value })}
                      className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Category
                    </label>
                    <input
                      type="text"
                      maxLength={60}
                      value={editingGame.category || ''}
                      onChange={(e) => setEditingGame({ ...editingGame, category: e.target.value })}
                      className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Description
                  </label>
                  <textarea
                    rows={3}
                    maxLength={500}
                    value={editingGame.description || ''}
                    onChange={(e) => setEditingGame({ ...editingGame, description: e.target.value })}
                    className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Game Source URL / GitHub .HTML / Iframe
                  </label>
                  <input
                    type="text"
                    value={editingGame.src || ''}
                    onChange={(e) => setEditingGame({ ...editingGame, src: e.target.value })}
                    placeholder="https://... or /api/gh-game/..."
                    className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Controls
                    </label>
                    <input
                      type="text"
                      maxLength={240}
                      value={editingGame.controls || ''}
                      onChange={(e) => setEditingGame({ ...editingGame, controls: e.target.value })}
                      className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      GitHub Repo / Author
                    </label>
                    <input
                      type="text"
                      maxLength={160}
                      value={editingGame.repo || ''}
                      onChange={(e) => setEditingGame({ ...editingGame, repo: e.target.value })}
                      className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <label className="flex cursor-pointer items-center gap-2 text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={Boolean(editingGame.featured)}
                      onChange={(e) => setEditingGame({ ...editingGame, featured: e.target.checked })}
                      className="h-4 w-4 accent-amber-600"
                    />
                    Featured badge
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={Boolean(editingGame.hidden)}
                      onChange={(e) => setEditingGame({ ...editingGame, hidden: e.target.checked })}
                      className="h-4 w-4 accent-rose-600"
                    />
                    Hide from visitors
                  </label>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingGame(null)}
                    className="win98-button rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="win98-button inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {saving ? 'Publishing...' : 'Publish Globally'}
                  </button>
                </div>
              </form>
            ) : (
              <div className="win98-surface rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-700 dark:bg-slate-900">
                <Sparkles className="mx-auto h-7 w-7 text-amber-500" />
                <p className="mt-2 text-xs font-medium text-slate-700 dark:text-slate-200">
                  Select any game on the left to edit its poster, description, controls, or URL — or
                  click &ldquo;Add Global Game&rdquo; to publish a new entry for all visitors.
                </p>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* SECTION 2: Emulator ROMs & Hacks Editor */}
      {devSection === 'emulators' ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <div className="win98-surface rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <select
                  value={selectedSystemId}
                  onChange={(e) => {
                    setSelectedSystemId(e.target.value);
                    setEditingRom(null);
                  }}
                  className="win98-inset rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                >
                  {baseSystems.map((sys) => (
                    <option key={sys.id} value={sys.id}>
                      {sys.name} ({sys.fullName})
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={startNewRom}
                  className="win98-button inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Global ROM / Hack
                </button>
              </div>

              <div className="relative mt-3">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={romSearch}
                  onChange={(e) => setRomSearch(e.target.value)}
                  placeholder="Filter ROMs in this system..."
                  className="win98-inset w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div className="mt-4 max-h-[560px] space-y-2 overflow-y-auto pr-1">
                {mergedSystemRoms.map((rom) => {
                  const selected = editingRom?.id === rom.id;
                  return (
                    <div
                      key={rom.id}
                      className={`flex items-center justify-between gap-3 rounded-lg border p-2.5 transition-colors ${
                        selected
                          ? 'border-amber-500 bg-amber-500/10'
                          : 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/60'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setEditingRom({
                            ...rom,
                            poster: rom.poster || rom.cover || '',
                            isNew: false,
                            systemId: currentSystemObj.id,
                            mode: rom.isCustomGlobal ? 'custom' : 'override',
                          })
                        }
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <div className="h-12 w-16 shrink-0 overflow-hidden rounded bg-slate-900">
                          <ArtworkPoster
                            src={rom.poster}
                            title={rom.title}
                            aspectClass="h-full w-full"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                              {rom.title}
                            </span>
                            {rom.hasOverride ? (
                              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                                {rom.isCustomGlobal ? 'Dev Added' : 'Edited'}
                              </span>
                            ) : null}
                            {rom.hidden ? (
                              <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-rose-500">
                                Hidden
                              </span>
                            ) : null}
                          </div>
                          <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {rom.genre} · Core: {rom.core}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleToggleRomHidden(rom)}
                          title={rom.hidden ? 'Show to visitors' : 'Hide from visitors'}
                          className="win98-button rounded border border-slate-300 bg-white p-1.5 text-slate-600 hover:text-amber-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                        >
                          {rom.hidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                        {rom.hasOverride ? (
                          <button
                            type="button"
                            onClick={() => handleRevertRom(rom.id, rom.title)}
                            title="Revert / Delete Override"
                            className="win98-button rounded border border-rose-300 bg-rose-50 p-1.5 text-rose-600 hover:bg-rose-100 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-400"
                          >
                            {rom.isCustomGlobal ? (
                              <Trash2 className="h-3.5 w-3.5" />
                            ) : (
                              <RotateCcw className="h-3.5 w-3.5" />
                            )}
                          </button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="lg:col-span-5">
            {editingRom ? (
              <form
                onSubmit={handleSaveRomSubmit}
                className="win98-surface space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
                  <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                    {editingRom.isNew ? 'Add Global Emulator ROM' : `Edit "${editingRom.title}"`}
                  </h2>
                  <span className="font-mono text-[11px] text-slate-400">
                    {normalizeDocId(editingRom.id)}
                  </span>
                </div>

                <div className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800">
                  <ArtworkPoster
                    src={editingRom.poster}
                    title={editingRom.title || 'ROM Poster Preview'}
                    subtitle={editingRom.genre}
                    aspectClass="aspect-[16/9]"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Poster Image URL
                  </label>
                  <input
                    type="text"
                    value={editingRom.poster || ''}
                    onChange={(e) => setEditingRom({ ...editingRom, poster: e.target.value })}
                    placeholder="https://... or /src/assets/images/..."
                    className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      ROM Title
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={editingRom.title || ''}
                      onChange={(e) => setEditingRom({ ...editingRom, title: e.target.value })}
                      className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Genre
                    </label>
                    <input
                      type="text"
                      maxLength={60}
                      value={editingRom.genre || ''}
                      onChange={(e) => setEditingRom({ ...editingRom, genre: e.target.value })}
                      className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      EmulatorJS Core
                    </label>
                    <input
                      type="text"
                      maxLength={40}
                      value={editingRom.core || ''}
                      onChange={(e) => setEditingRom({ ...editingRom, core: e.target.value })}
                      placeholder="nes, snes, gb, gba, nds, n64..."
                      className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Base ROM Hint (if patch)
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={editingRom.baseRomHint || ''}
                      onChange={(e) => setEditingRom({ ...editingRom, baseRomHint: e.target.value })}
                      placeholder="e.g. Pokémon FireRed (.gba)"
                      className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    ROM Download URL (GitHub / Archive.org)
                  </label>
                  <input
                    type="text"
                    value={editingRom.url || ''}
                    onChange={(e) => setEditingRom({ ...editingRom, url: e.target.value })}
                    placeholder="https://raw.githubusercontent.com/..."
                    className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Optional Patch URL (.bps / .ips / .zip)
                  </label>
                  <input
                    type="text"
                    value={editingRom.patchUrl || ''}
                    onChange={(e) => setEditingRom({ ...editingRom, patchUrl: e.target.value })}
                    placeholder="https://github.com/..."
                    className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Description
                  </label>
                  <textarea
                    rows={3}
                    maxLength={500}
                    value={editingRom.description || ''}
                    onChange={(e) => setEditingRom({ ...editingRom, description: e.target.value })}
                    className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>

                <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={Boolean(editingRom.hidden)}
                    onChange={(e) => setEditingRom({ ...editingRom, hidden: e.target.checked })}
                    className="h-4 w-4 accent-rose-600"
                  />
                  Hide this ROM globally from visitors
                </label>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingRom(null)}
                    className="win98-button rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="win98-button inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {saving ? 'Publishing...' : 'Publish Globally'}
                  </button>
                </div>
              </form>
            ) : (
              <div className="win98-surface rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-700 dark:bg-slate-900">
                <Cpu className="mx-auto h-7 w-7 text-amber-500" />
                <p className="mt-2 text-xs font-medium text-slate-700 dark:text-slate-200">
                  Pick any console ROM or Pokémon Hack on the left to change its poster,
                  description, ROM URL, or core globally — or click &ldquo;Add Global ROM /
                  Hack&rdquo;.
                </p>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* SECTION 3: Global Site & Visitor Defaults */}
      {devSection === 'global' ? (
        <form
          onSubmit={handleSaveGlobalSite}
          className="win98-surface mx-auto max-w-3xl space-y-5 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
        >
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Site-Wide Branding, Announcement Banner &amp; Visitor Defaults
          </h2>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Site Brand Wordmark
              </label>
              <input
                type="text"
                maxLength={80}
                value={siteName}
                onChange={(e) => setSiteName(e.target.value)}
                className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Default Theme for New Visitors
              </label>
              <select
                value={defaultTheme}
                onChange={(e) => setDefaultTheme(e.target.value)}
                className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              >
                <option value="dark">Dark Slate</option>
                <option value="light">Retro Daylight</option>
                <option value="win98">Windows 98 Classic</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Header Tagline (optional)
            </label>
            <input
              type="text"
              maxLength={180}
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              placeholder="Unblocked HTML5 Arcade, Emulators & Proxy"
              className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          <div className="space-y-2 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
            <label className="flex cursor-pointer items-center justify-between">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Display Global Announcement Banner for All Visitors
              </span>
              <input
                type="checkbox"
                checked={announcementEnabled}
                onChange={(e) => setAnnouncementEnabled(e.target.checked)}
                className="h-4 w-4 accent-amber-600"
              />
            </label>
            <input
              type="text"
              maxLength={300}
              value={announcementText}
              onChange={(e) => setAnnouncementText(e.target.value)}
              placeholder="New GitHub HTML5 games & Pokémon ROM Hacks added!"
              className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Default Proxy Homepage URL
              </label>
              <input
                type="url"
                maxLength={500}
                value={defaultProxyHome}
                onChange={(e) => setDefaultProxyHome(e.target.value)}
                className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Featured Game ID (optional)
              </label>
              <input
                type="text"
                maxLength={128}
                value={featuredGameId}
                onChange={(e) => setFeaturedGameId(e.target.value)}
                placeholder="e.g. slope-webgl or frickbears-3"
                className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Bottom AI &amp; Non-Harmful Disclaimer Copy
            </label>
            <textarea
              rows={2}
              maxLength={400}
              value={disclaimerText}
              onChange={(e) => setDisclaimerText(e.target.value)}
              className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="win98-button inline-flex items-center gap-2 rounded-lg bg-amber-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Saving...' : 'Save & Publish Global Settings'}
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
