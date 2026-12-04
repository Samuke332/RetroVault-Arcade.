import { useMemo, useState } from 'react';
import {
  Search,
  Play,
  Maximize2,
  Minimize2,
  RotateCw,
  Globe,
  Plus,
  Trash2,
  X,
  Upload,
  Download,
  ExternalLink,
  Heart,
} from 'lucide-react';
import ArtworkPoster from './ArtworkPoster.jsx';
import { parseIframeSnippet, playUiSound, sanitizeUrl } from '../utils/storage.js';

const GAME_CATEGORIES = ['All', 'Favorites', 'Puzzle', 'Arcade', 'Action', 'Custom'];
const FNF_CATEGORIES = ['All', 'Favorites', 'Base & Weeks', 'Kade Engine', 'Psych Engine', 'Custom'];
const FNAF_CATEGORIES = ['All', 'Favorites', "Frickbear's", 'Classic FNaF (1–4)', 'Spin-offs & Simulators', 'Custom'];

export default function GamesVault({
  mode = 'games',
  games,
  customGames,
  onAddCustomGame,
  onDeleteCustomGame,
  onImportCustomGames,
  onOpenInProxy,
  settings,
  addModalOpen,
  setAddModalOpen,
  favoriteIds = [],
  onToggleFavorite,
}) {
  const isFnf = mode === 'fnf';
  const isFnaf = mode === 'fnaf';
  const categories = isFnf ? FNF_CATEGORIES : isFnaf ? FNAF_CATEGORIES : GAME_CATEGORIES;
  const selectableCategories = isFnf
    ? ['Base & Weeks', 'Kade Engine', 'Psych Engine', 'Rhythm']
    : isFnaf
      ? ["Frickbear's", 'Classic FNaF (1–4)', 'Spin-offs & Simulators', 'Horror']
      : ['Puzzle', 'Arcade', 'Action'];

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [activeGame, setActiveGame] = useState(null);
  const [useProxyFrame, setUseProxyFrame] = useState(settings.proxyMode === 'always');
  const [fullscreen, setFullscreen] = useState(false);
  const [frameKey, setFrameKey] = useState(0);

  // Add Game Modal state
  const [addMode, setAddMode] = useState('iframe');
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState(
    isFnf ? 'Kade Engine' : isFnaf ? 'Classic FNaF (1–4)' : 'Arcade'
  );
  const [newRepo, setNewRepo] = useState('');
  const [newInput, setNewInput] = useState('');
  const [newPoster, setNewPoster] = useState('');
  const [newHtmlContent, setNewHtmlContent] = useState('');
  const [newFileName, setNewFileName] = useState('');
  const [formError, setFormError] = useState('');

  const allGames = useMemo(() => {
    const customTagged = customGames.map((g) => ({ ...g, isCustom: true }));
    return [...customTagged, ...games];
  }, [games, customGames]);

  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const filteredGames = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allGames.filter((g) => {
      const catMatch =
        category === 'All' ||
        (category === 'Favorites'
          ? favoriteSet.has(g.id)
          : category === 'Custom'
            ? Boolean(g.isCustom)
            : g.category === category);
      if (!catMatch) return false;
      if (!q) return true;
      return (
        g.title.toLowerCase().includes(q) ||
        g.category.toLowerCase().includes(q) ||
        (g.repo || '').toLowerCase().includes(q) ||
        (g.description || '').toLowerCase().includes(q)
      );
    });
  }, [allGames, search, category, favoriteSet]);

  function launchGame(game) {
    playUiSound(settings.soundFx, 'launch');
    setActiveGame(game);
    setUseProxyFrame(settings.proxyMode === 'always');
    setFullscreen(Boolean(settings.autoFullscreen));
    setFrameKey((k) => k + 1);
  }

  function handleHtmlFileUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.html') && !file.name.toLowerCase().endsWith('.htm')) {
      setFormError('Please select a .html or .htm file.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setNewHtmlContent(String(reader.result || ''));
      setNewFileName(file.name);
      if (!newTitle) {
        setNewTitle(file.name.replace(/\.(html|htm)$/i, ''));
      }
      setFormError('');
    };
    reader.readAsText(file);
  }

  function handleSaveCustomGame(e) {
    e.preventDefault();
    setFormError('');
    const title = newTitle.trim();
    if (!title) {
      setFormError('Enter a game title.');
      return;
    }

    const poster = sanitizeUrl(newPoster);

    if (addMode === 'file') {
      if (!newHtmlContent.trim()) {
        setFormError('Upload an .html game file first.');
        return;
      }
      onAddCustomGame({
        id: `custom-${Date.now()}`,
        title,
        category: newCategory,
        repo: newFileName || 'Local HTML File',
        year: String(new Date().getFullYear()),
        src: '',
        htmlDoc: newHtmlContent,
        iframe: `<iframe title="${title.replace(/"/g, '')}" sandbox="allow-scripts allow-pointer-lock allow-same-origin" allowfullscreen></iframe>`,
        poster,
        controls: 'Custom uploaded HTML5 game',
        description: `Uploaded from ${newFileName || 'local .html file'}.`,
      });
    } else {
      const parsed = parseIframeSnippet(newInput);
      if (!parsed.src) {
        setFormError('Enter a valid https:// URL, GitHub .html link, or <iframe> snippet.');
        return;
      }
      onAddCustomGame({
        id: `custom-${Date.now()}`,
        title,
        category: newCategory,
        repo: newRepo.trim() || 'User Iframe',
        year: String(new Date().getFullYear()),
        src: parsed.src,
        iframe: parsed.iframe,
        poster,
        controls: 'Custom iframe game',
        description: 'Added by visitor via iframe / GitHub HTML link.',
      });
    }

    setNewTitle('');
    setNewRepo('');
    setNewInput('');
    setNewPoster('');
    setNewHtmlContent('');
    setNewFileName('');
    setAddModalOpen(false);
    playUiSound(settings.soundFx, 'launch');
  }

  function exportGamesJson() {
    const payload = JSON.stringify(allGames, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'retrovault-games.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleImportGamesJson(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '[]'));
        if (!Array.isArray(parsed)) return;
        const valid = parsed
          .filter((item) => item && typeof item.title === 'string')
          .map((item, idx) => {
            const safe = parseIframeSnippet(item.iframe || item.src || '');
            return {
              id: item.id || `imported-${Date.now()}-${idx}`,
              title: item.title,
              category: item.category || 'Arcade',
              repo: item.repo || 'Imported JSON',
              year: item.year || '2026',
              src: safe.src || '',
              htmlDoc: typeof item.htmlDoc === 'string' ? item.htmlDoc : '',
              iframe: safe.iframe || item.iframe || '',
              poster: sanitizeUrl(item.poster || ''),
              controls: item.controls || 'Keyboard / Mouse',
              description: item.description || 'Imported iframe entry.',
            };
          })
          .filter((item) => item.src || item.htmlDoc);
        onImportCustomGames(valid);
      } catch {
        // Ignore invalid JSON
      }
    };
    reader.readAsText(file);
  }

  const activeIframeSrc = useMemo(() => {
    if (!activeGame) return '';
    if (activeGame.htmlDoc) return '';
    if (useProxyFrame && activeGame.src && activeGame.src.startsWith('http')) {
      return `/api/proxy?url=${encodeURIComponent(activeGame.src)}`;
    }
    return activeGame.src;
  }, [activeGame, useProxyFrame]);

  return (
    <div className="space-y-8">
      {/* Hero Banner */}
      <section className="win98-surface overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="grid items-stretch lg:grid-cols-12">
          <div className="flex flex-col justify-between p-6 lg:col-span-7 lg:p-8">
            <div className="space-y-4">
              <div className="text-xs font-medium text-amber-700 dark:text-amber-400">
                {isFnf
                  ? `Friday Night Funkin' Hub · ${allGames.length} Playable Mods & Builds`
                  : isFnaf
                    ? `Fazbear & Frickbear Archive · ${allGames.length} Survival Horror Ports`
                    : `GitHub HTML5 Archive · ${allGames.length} Unblocked Classics`}
              </div>
              <h1 className="max-w-xl font-display text-3xl font-bold tracking-tight text-slate-900 text-balance dark:text-white lg:text-4xl">
                {isFnf
                  ? "Friday Night Funkin' & Verified HTML5 Mods"
                  : isFnaf
                    ? "Five Nights at Frickbear's & FNaF Collection"
                    : 'Unblocked GitHub HTML5 Games & Arcade Vault'}
              </h1>
              <p className="max-w-xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {isFnf
                  ? "Play anime-kun32's HTML5 Friday Night Funkin' build alongside Whitty, Tricky, Matt, Shaggy, Sky, NEO, Undertale, Dusttale, Week 7, and CG5 mods directly in sandboxed iframes or our inbuilt proxy."
                  : isFnaf
                    ? "Play Five Nights at Frickbear's 3 alongside FNaF 1–4, Sister Location, Ultimate Custom Night, Pizzeria Simulator, and FNaF World hosted directly from verified GitHub HTML5 builds."
                    : 'Play open-source GitHub HTML5 puzzle, arcade, and action classics directly inside sandboxed iframes or our inbuilt web proxy, or import your own standalone .HTML files.'}
              </p>
            </div>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() =>
                  launchGame(
                    allGames.find(
                      (g) =>
                        g.id ===
                        (isFnf ? 'friday-night-funkin' : isFnaf ? 'frickbears-3' : 'outrun-racer')
                    ) || allGames[0]
                  )
                }
                className="win98-button inline-flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-amber-700 whitespace-nowrap shrink-0"
              >
                <Play className="h-4 w-4" />
                {isFnf ? 'Play Original FNF' : isFnaf ? "Play Frickbear's 3" : 'Play OutRun Racer'}
              </button>
              <button
                type="button"
                onClick={() =>
                  launchGame(
                    allGames.find(
                      (g) =>
                        g.id ===
                        (isFnf ? 'fnf-vs-whitty' : isFnaf ? 'fnaf-1' : 'tetris-react')
                    ) || allGames[1]
                  )
                }
                className="win98-button inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
              >
                <Play className="h-4 w-4" />
                {isFnf
                  ? 'Play Vs. Whitty V2'
                  : isFnaf
                    ? "Play Five Nights at Freddy's"
                    : 'Play Retro Tetris'}
              </button>
              <button
                type="button"
                onClick={() => setAddModalOpen(true)}
                className="win98-button inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" />
                {isFnf ? 'Add FNF Mod / HTML' : isFnaf ? 'Add FNaF / Horror HTML' : 'Add HTML / Iframe'}
              </button>
            </div>
          </div>
          <div className="relative min-h-[220px] bg-slate-950 lg:col-span-5">
            <img
              src={
                isFnf
                  ? '/src/assets/images/poster_friday_funkin_1796340311080.jpg'
                  : isFnaf
                    ? '/src/assets/images/poster_frickbears_three_1796340310855.jpg'
                    : '/src/assets/images/hero_arcade_vault_1796340311108.jpg'
              }
              alt={
                isFnf
                  ? "Friday Night Funkin' neon rhythm stage artwork"
                  : isFnaf
                    ? "Five Nights at Frickbear's & FNaF horror security monitor artwork"
                    : 'Retro arcade cabinet and translucent handheld consoles on desk'
              }
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          </div>
        </div>
      </section>

      {/* Active Game Theater */}
      {activeGame ? (
        <section
          className={`win98-surface overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 ${
            fullscreen ? 'fixed inset-3 z-50 flex flex-col shadow-2xl' : ''
          }`}
        >
          <div className="win98-titlebar flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            <div className="min-w-0">
              <div className="truncate font-display text-base font-semibold text-slate-900 dark:text-white">
                {activeGame.title}
              </div>
              <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                {activeGame.category} · {activeGame.repo} · {activeGame.controls}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {!activeGame.htmlDoc && activeGame.src?.startsWith('http') ? (
                <button
                  type="button"
                  onClick={() => setUseProxyFrame((v) => !v)}
                  className={`win98-button inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    useProxyFrame
                      ? 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                      : 'border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  <Globe className="h-3.5 w-3.5" />
                  {useProxyFrame ? 'Proxy Frame: On' : 'Proxy Frame: Off'}
                </button>
              ) : null}
              {!activeGame.htmlDoc && activeGame.src ? (
                <button
                  type="button"
                  onClick={() => onOpenInProxy(activeGame.src)}
                  className="win98-button inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open in Browser
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setFrameKey((k) => k + 1)}
                className="win98-button inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
              >
                <RotateCw className="h-3.5 w-3.5" />
                Reload
              </button>
              <button
                type="button"
                onClick={() => setFullscreen((f) => !f)}
                className="win98-button inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
              >
                {fullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                {fullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveGame(null);
                  setFullscreen(false);
                }}
                className="win98-button inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-700 whitespace-nowrap shrink-0"
              >
                <X className="h-3.5 w-3.5" />
                Close
              </button>
            </div>
          </div>

          <div className={`relative w-full bg-black ${fullscreen ? 'flex-1' : 'aspect-video min-h-[460px]'}`}>
            {activeGame.htmlDoc ? (
              <iframe
                key={frameKey}
                title={activeGame.title}
                srcDoc={activeGame.htmlDoc}
                sandbox="allow-scripts allow-pointer-lock allow-same-origin"
                allowFullScreen
                className="h-full w-full border-0"
              />
            ) : (
              <iframe
                key={`${frameKey}-${useProxyFrame ? 'p' : 'd'}`}
                title={activeGame.title}
                src={activeIframeSrc}
                allow="autoplay; fullscreen; gamepad; keyboard-map"
                allowFullScreen
                className="h-full w-full border-0"
              />
            )}
          </div>
        </section>
      ) : null}

      {/* Search & Dynamic Category Toolbar */}
      <section className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full lg:max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              isFnf
                ? 'Search FNF mods, engines, or GitHub repos...'
                : isFnaf
                  ? "Search FNaF, Frickbear's, or GitHub ports..."
                  : 'Search games, GitHub repos, or genres...'
            }
            className="win98-inset w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80">
            {categories.map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    playUiSound(settings.soundFx);
                    setCategory(cat);
                  }}
                  className={`win98-button rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'win98-button-active bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-amber-400'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={exportGamesJson}
            className="win98-button inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export JSON
          </button>

          <label className="win98-button inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 whitespace-nowrap shrink-0">
            <Upload className="h-3.5 w-3.5" />
            Import JSON
            <input type="file" accept=".json,application/json" onChange={handleImportGamesJson} className="hidden" />
          </label>
        </div>
      </section>

      {/* Games Grid */}
      {filteredGames.length === 0 ? (
        <div className="win98-surface rounded-xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            No games match &ldquo;{search}&rdquo; in {category}.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setCategory('All');
            }}
            className="win98-button mt-3 rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div
          className={`grid gap-5 sm:grid-cols-2 lg:grid-cols-3 ${
            settings.compactGrid ? 'xl:grid-cols-5' : 'xl:grid-cols-4'
          }`}
        >
          {filteredGames.map((game) => {
            const isFav = favoriteSet.has(game.id);
            return (
              <article
                key={game.id}
                className="win98-surface group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white transition-colors hover:border-amber-500/60 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-amber-500/50"
              >
                <button
                  type="button"
                  onClick={() => launchGame(game)}
                  className="relative w-full text-left focus:outline-none"
                >
                  <ArtworkPoster
                    src={game.poster}
                    title={game.title}
                    subtitle={game.repo}
                    aspectClass="aspect-[4/3]"
                  />
                  {game.featured ? (
                    <span className="absolute left-2.5 top-2.5 z-10 rounded bg-amber-600/95 px-2 py-0.5 text-[10px] font-semibold text-white shadow">
                      Featured
                    </span>
                  ) : null}
                  <div className="pointer-events-none absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-slate-950/95 via-slate-950/80 to-slate-950/25 p-3.5 opacity-0 transition-all duration-200 group-hover:opacity-100 group-focus-within:opacity-100">
                    <div className="translate-y-1.5 transition-transform duration-200 group-hover:translate-y-0 group-focus-within:translate-y-0">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-400">
                        {game.category} · {game.year || '2024'}
                      </div>
                      <p className="mt-1 line-clamp-4 text-xs leading-relaxed text-slate-100">
                        {game.description || 'Play directly in your browser from GitHub HTML5.'}
                      </p>
                      {game.controls ? (
                        <div className="mt-1.5 truncate border-t border-white/15 pt-1.5 text-[10px] text-slate-300">
                          Controls: {game.controls}
                        </div>
                      ) : null}
                    </div>
                  </div>
                </button>

                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {game.category} · {game.repo} · {game.year || '2024'}
                    </div>
                    <h2 className="mt-1 font-display text-base font-semibold text-slate-900 dark:text-white">
                      {game.title}
                    </h2>
                    <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {game.description}
                    </p>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => launchGame(game)}
                      className="win98-button inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-amber-600 dark:bg-amber-600 dark:hover:bg-amber-500 whitespace-nowrap shrink-0"
                    >
                      <Play className="h-3.5 w-3.5" />
                      Play Now
                    </button>

                    <div className="flex items-center gap-2">
                      {onToggleFavorite ? (
                        <button
                          type="button"
                          onClick={() => onToggleFavorite(game.id)}
                          aria-label={isFav ? `Unfavorite ${game.title}` : `Favorite ${game.title}`}
                          className={`win98-button rounded-lg border p-1.5 transition-colors ${
                            isFav
                              ? 'border-rose-400 bg-rose-50 text-rose-600 dark:border-rose-700 dark:bg-rose-950/40 dark:text-rose-400'
                              : 'border-slate-200 text-slate-400 hover:text-rose-500 dark:border-slate-700 dark:text-slate-400'
                          }`}
                        >
                          <Heart className={`h-3.5 w-3.5 ${isFav ? 'fill-current' : ''}`} />
                        </button>
                      ) : null}

                      {game.isCustom ? (
                        <button
                          type="button"
                          onClick={() => onDeleteCustomGame(game.id)}
                          aria-label={`Remove ${game.title}`}
                          className="win98-button rounded-lg border border-slate-200 p-2 text-slate-500 hover:text-rose-600 dark:border-slate-700 dark:text-slate-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onOpenInProxy(game.src)}
                          className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white whitespace-nowrap"
                        >
                          Proxy
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Add Custom Game Modal */}
      {addModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="win98-surface w-full max-w-lg overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="win98-titlebar flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Add Custom Iframe or HTML5 Game
              </h3>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="win98-button rounded p-1 text-slate-500 hover:text-slate-900 dark:text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCustomGame} className="space-y-4 p-5">
              <div className="flex gap-2 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setAddMode('iframe')}
                  className={`win98-button flex-1 rounded-md py-1.5 text-xs font-medium ${
                    addMode === 'iframe'
                      ? 'win98-button-active bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  GitHub URL / Iframe Code
                </button>
                <button
                  type="button"
                  onClick={() => setAddMode('file')}
                  className={`win98-button flex-1 rounded-md py-1.5 text-xs font-medium ${
                    addMode === 'file'
                      ? 'win98-button-active bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Upload .HTML File
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Game Title
                  </label>
                  <input
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="e.g. Slope Unblocked"
                    className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Category
                  </label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  >
                    {selectableCategories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {addMode === 'iframe' ? (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      GitHub .HTML URL or &lt;iframe&gt; Snippet
                    </label>
                    <textarea
                      rows={3}
                      value={newInput}
                      onChange={(e) => setNewInput(e.target.value)}
                      placeholder='https://github.com/user/repo/blob/main/index.html or <iframe src="https://..."></iframe>'
                      className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        GitHub Repo (optional)
                      </label>
                      <input
                        type="text"
                        value={newRepo}
                        onChange={(e) => setNewRepo(e.target.value)}
                        placeholder="user/game-repo"
                        className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Poster Image URL (optional)
                      </label>
                      <input
                        type="url"
                        value={newPoster}
                        onChange={(e) => setNewPoster(e.target.value)}
                        placeholder="https://..."
                        className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                      />
                    </div>
                  </div>
                </>
              ) : (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Choose Local .HTML Game File
                  </label>
                  <label className="win98-inset flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center hover:border-amber-500 dark:border-slate-700 dark:bg-slate-950">
                    <Upload className="mb-2 h-5 w-5 text-slate-400" />
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                      {newFileName ? `Loaded: ${newFileName}` : 'Click to choose a standalone .html game file'}
                    </span>
                    <input type="file" accept=".html,.htm,text/html" onChange={handleHtmlFileUpload} className="hidden" />
                  </label>
                </div>
              )}

              {formError ? (
                <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{formError}</p>
              ) : null}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="win98-button rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="win98-button rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700"
                >
                  Save to Library
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
