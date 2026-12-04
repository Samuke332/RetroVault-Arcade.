import { useEffect, useMemo, useRef, useState } from 'react';
import { EyeOff, LogIn, Shield, User, Wrench } from 'lucide-react';
import initialGames from './data/games.json';
import initialFnfGames from './data/fnf.json';
import initialFnafGames from './data/fnaf-collection.json';
import initialRoms from './data/roms.json';
import initialVideosData from './data/videos.json';
import GamesVault from './components/GamesVault.jsx';
import EmulatorHub from './components/EmulatorHub.jsx';
import VideosHub from './components/VideosHub.jsx';
import ProxyBrowser from './components/ProxyBrowser.jsx';
import SettingsView from './components/SettingsView.jsx';
import AccountModal from './components/AccountModal.jsx';
import DevPanel from './components/DevPanel.jsx';
import { loadJsonStorage, playUiSound, sanitizeUrl, saveJsonStorage } from './utils/storage.js';
import {
  deleteUserCustomGame,
  deleteUserPlaylist,
  deleteUserVideo,
  ensureUserProfile,
  isOwnerAccount,
  loadUserVaultCollections,
  saveUserCustomGame,
  saveUserPlaylist,
  saveUserPreferences,
  saveUserVideo,
  signInWithGoogleAccount,
  signOutAccount,
  subscribeAuthState,
  subscribeEmulatorOverrides,
  subscribeGameOverrides,
  subscribeGlobalSiteConfig,
  subscribeUserPreferences,
  subscribeUserProfile,
  updateUserProfileDoc,
} from './firebase.js';

const DEFAULT_SETTINGS = {
  theme: 'dark',
  proxyMode: 'auto',
  ffSpeed: 2,
  tabCloak: 'default',
  customCloakTitle: '',
  crtOverlay: false,
  soundFx: true,
  panicEnabled: false,
  panicKey: 'Backquote',
  panicMode: 'decoy',
  panicUrl: 'https://classroom.google.com',
  autoFullscreen: false,
  preventAccidentalClose: false,
  reduceMotion: false,
  compactGrid: false,
  defaultTab: 'games',
  searchEngine: 'bing',
};

function makeSvgFavicon(bgColor, letter) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="${bgColor}"/><text x="16" y="22" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="18" fill="#ffffff">${letter}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

const CLOAK_PRESETS = {
  default: {
    title: 'RetroVault Arcade — Unblocked Games, Consoles & Proxy',
    icon: makeSvgFavicon('#d97706', 'R'),
  },
  docs: {
    title: 'Untitled document - Google Docs',
    icon: makeSvgFavicon('#2563eb', 'D'),
  },
  classroom: {
    title: 'Home - Classroom',
    icon: makeSvgFavicon('#16a34a', 'C'),
  },
  drive: {
    title: 'My Drive - Google Drive',
    icon: makeSvgFavicon('#0ea5e9', 'G'),
  },
  canvas: {
    title: 'Dashboard - Canvas',
    icon: makeSvgFavicon('#dc2626', 'C'),
  },
  desmos: {
    title: 'Desmos | Graphing Calculator',
    icon: makeSvgFavicon('#15803d', 'd'),
  },
  wikipedia: {
    title: 'Wikipedia, the free encyclopedia',
    icon: makeSvgFavicon('#334155', 'W'),
  },
  custom: {
    title: 'Study Notes',
    icon: makeSvgFavicon('#2563eb', 'N'),
  },
};

const BASE_NAV_ITEMS = [
  { id: 'games', label: 'Games' },
  { id: 'fnf', label: 'FNF' },
  { id: 'fnaf', label: 'FNaF' },
  { id: 'emulators', label: 'Emulators' },
  { id: 'videos', label: 'Videos' },
  { id: 'browser', label: 'Browser' },
  { id: 'settings', label: 'Settings' },
];

const FNF_CATEGORY_SET = new Set(['Rhythm', 'Base & Weeks', 'Kade Engine', 'Psych Engine', 'FNF']);
const FNAF_CATEGORY_SET = new Set([
  'Horror',
  'FNaF',
  "Frickbear's",
  'Classic FNaF (1–4)',
  'Spin-offs & Simulators',
]);

function isFnfCustomGame(game) {
  if (!game) return false;
  if (FNF_CATEGORY_SET.has(game.category)) return true;
  const title = (game.title || '').toLowerCase();
  return title.includes('fnf') || title.includes('funkin');
}

function isFnafCustomGame(game) {
  if (!game) return false;
  if (FNAF_CATEGORY_SET.has(game.category)) return true;
  const title = (game.title || '').toLowerCase();
  return (
    title.includes('fnaf') ||
    title.includes('freddy') ||
    title.includes('frickbear') ||
    title.includes('sister location') ||
    title.includes('custom night')
  );
}

const LEGACY_BROKEN_YT_IDS = new Set([
  'ENhoURfvY0Q',
  'EcoeItyjclI',
  'Hmk4ME12t4q',
  'AIMEcs6z9yQ',
  'UI6ZHkcC73Xs',
  'H3GWmDv3NHK',
  'Gq3kZ1MYLHE',
]);

function loadRepairedVideos() {
  const saved = loadJsonStorage('rv_videos_v1', null);
  if (!Array.isArray(saved) || saved.length === 0) {
    return initialVideosData.videos;
  }
  const hasBroken = saved.some((v) => LEGACY_BROKEN_YT_IDS.has(v.youtubeId));
  if (!hasBroken) return saved;
  const userCustom = saved.filter(
    (v) => !LEGACY_BROKEN_YT_IDS.has(v.youtubeId) && v.youtubeId !== 'l18A5BOTlzE'
  );
  return [...userCustom, ...initialVideosData.videos];
}

function loadRepairedPlaylists() {
  const savedVideos = loadJsonStorage('rv_videos_v1', null);
  const hadBroken =
    Array.isArray(savedVideos) && savedVideos.some((v) => LEGACY_BROKEN_YT_IDS.has(v.youtubeId));
  const savedPlaylists = loadJsonStorage('rv_playlists_v1', null);
  if (!Array.isArray(savedPlaylists) || savedPlaylists.length === 0 || hadBroken) {
    return initialVideosData.playlists;
  }
  return savedPlaylists;
}

function mergeCatalogGames(baseList, catalogName, overrides, hiddenIdsSet, featuredGameId) {
  const overrideById = new Map();
  overrides.forEach((o) => {
    if (o && o.id) overrideById.set(o.id, o);
  });

  const baseIds = new Set(baseList.map((g) => g.id));
  const merged = [];

  // Dev-published global new games first
  overrides
    .filter(
      (o) =>
        o &&
        o.catalog === catalogName &&
        o.mode === 'custom' &&
        o.published !== false &&
        !o.hidden &&
        !hiddenIdsSet.has(o.id) &&
        !baseIds.has(o.id)
    )
    .forEach((o) => {
      merged.push({
        ...o,
        featured: Boolean(o.featured || (featuredGameId && o.id === featuredGameId)),
      });
    });

  baseList.forEach((baseItem) => {
    const ov = overrideById.get(baseItem.id);
    if (ov) {
      if (ov.hidden || hiddenIdsSet.has(baseItem.id)) return;
      merged.push({
        ...baseItem,
        ...ov,
        featured: Boolean(ov.featured || (featuredGameId && baseItem.id === featuredGameId)),
      });
    } else if (!hiddenIdsSet.has(baseItem.id)) {
      merged.push({
        ...baseItem,
        featured: Boolean(featuredGameId && baseItem.id === featuredGameId),
      });
    }
  });

  return merged;
}

export default function App() {
  const [settings, setSettings] = useState(() => ({
    ...DEFAULT_SETTINGS,
    ...loadJsonStorage('rv_settings_v1', {}),
  }));
  const [activeTab, setActiveTab] = useState(() => {
    const saved = loadJsonStorage('rv_settings_v1', DEFAULT_SETTINGS);
    const candidate = saved?.defaultTab || 'games';
    return BASE_NAV_ITEMS.some((i) => i.id === candidate) ? candidate : 'games';
  });
  const [addGameModalOpen, setAddGameModalOpen] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [proxyJumpRequest, setProxyJumpRequest] = useState(null);
  const [panicActive, setPanicActive] = useState(false);

  const [customGames, setCustomGames] = useState(() =>
    loadJsonStorage('rv_custom_games_v1', [])
  );
  const [videos, setVideos] = useState(() => loadRepairedVideos());
  const [playlists, setPlaylists] = useState(() => loadRepairedPlaylists());
  const [localFavorites, setLocalFavorites] = useState(() =>
    loadJsonStorage('rv_favorites_v1', [])
  );

  // Firebase Auth & Account state
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [userProfile, setUserProfile] = useState(null);

  // Global Firestore Catalog & Config state
  const [siteConfig, setSiteConfig] = useState(null);
  const [gameOverrides, setGameOverrides] = useState([]);
  const [emulatorOverrides, setEmulatorOverrides] = useState([]);

  const hasSavedLocalThemeRef = useRef(Boolean(window.localStorage.getItem('rv_settings_v1')));
  const isOwner = useMemo(() => isOwnerAccount(user), [user]);
  const syncSaveTimerRef = useRef(null);

  const navItems = useMemo(
    () => (isOwner ? [...BASE_NAV_ITEMS, { id: 'dev', label: 'Dev' }] : BASE_NAV_ITEMS),
    [isOwner]
  );

  // Keep activeTab out of 'dev' if not owner
  useEffect(() => {
    if (activeTab === 'dev' && !isOwner) {
      setActiveTab('games');
    }
  }, [activeTab, isOwner]);

  // Auth subscription
  useEffect(() => {
    const unsub = subscribeAuthState(async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthLoading(false);
      if (firebaseUser) {
        try {
          await ensureUserProfile(firebaseUser);
        } catch {
          // Handled inside ensureUserProfile
        }
      } else {
        setUserProfile(null);
      }
    });
    return () => unsub();
  }, []);

  // Global public subscriptions (apply to ALL visitors)
  useEffect(() => {
    const unsubSite = subscribeGlobalSiteConfig((cfg) => {
      setSiteConfig(cfg);
      if (cfg?.defaultTheme && !hasSavedLocalThemeRef.current) {
        setSettings((prev) => ({ ...prev, theme: cfg.defaultTheme }));
      }
    });
    const unsubGames = subscribeGameOverrides(isOwner, (list) => {
      setGameOverrides(list);
    });
    const unsubEmu = subscribeEmulatorOverrides(isOwner, (list) => {
      setEmulatorOverrides(list);
    });
    return () => {
      unsubSite();
      unsubGames();
      unsubEmu();
    };
  }, [isOwner]);

  // Authenticated user profile + cloud vault sync
  useEffect(() => {
    if (!user?.uid) return undefined;
    const unsubProfile = subscribeUserProfile(user.uid, (prof) => {
      setUserProfile(prof);
    });
    const unsubPrefs = subscribeUserPreferences(user.uid, (prefs) => {
      if (prefs) {
        setSettings((prev) => ({ ...prev, ...prefs }));
      }
    });

    loadUserVaultCollections(user.uid)
      .then((cloud) => {
        if (cloud.customGames?.length > 0) {
          setCustomGames((prev) => {
            const byId = new Map(prev.map((g) => [g.id, g]));
            cloud.customGames.forEach((g) => byId.set(g.id, g));
            return Array.from(byId.values());
          });
        }
        if (cloud.videos?.length > 0) {
          setVideos((prev) => {
            const byId = new Map(prev.map((v) => [v.id, v]));
            cloud.videos.forEach((v) => byId.set(v.id, v));
            return Array.from(byId.values());
          });
        }
        if (cloud.playlists?.length > 0) {
          setPlaylists((prev) => {
            const byId = new Map(prev.map((p) => [p.id, p]));
            cloud.playlists.forEach((p) => byId.set(p.id, p));
            return Array.from(byId.values());
          });
        }
      })
      .catch(() => {
        // Handled by loadUserVaultCollections
      });

    return () => {
      unsubProfile();
      unsubPrefs();
    };
  }, [user?.uid]);

  // Sync theme classes, reduced motion, tab cloak & dynamic favicon
  useEffect(() => {
    saveJsonStorage('rv_settings_v1', settings);
    const root = document.documentElement;
    root.classList.toggle('dark', settings.theme === 'dark');
    root.classList.toggle('theme-win98', settings.theme === 'win98');
    root.classList.toggle('crt-scanlines', Boolean(settings.crtOverlay));
    root.classList.toggle('reduce-motion', Boolean(settings.reduceMotion));

    const preset = CLOAK_PRESETS[settings.tabCloak] || CLOAK_PRESETS.default;
    const nextTitle =
      settings.tabCloak === 'custom' && settings.customCloakTitle?.trim()
        ? settings.customCloakTitle.trim()
        : preset.title;
    document.title = nextTitle;

    let link = document.querySelector("link[rel~='icon']");
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.href = preset.icon;

    if (user?.uid) {
      if (syncSaveTimerRef.current) clearTimeout(syncSaveTimerRef.current);
      syncSaveTimerRef.current = setTimeout(() => {
        saveUserPreferences(user.uid, settings).catch(() => {});
      }, 450);
    }
  }, [settings, user?.uid]);

  // Accidental tab close protection
  useEffect(() => {
    if (!settings.preventAccidentalClose) return undefined;
    function onBeforeUnload(e) {
      e.preventDefault();
      e.returnValue = '';
    }
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [settings.preventAccidentalClose]);

  // Panic / Boss Key keyboard shortcut
  useEffect(() => {
    if (!settings.panicEnabled) return undefined;
    function onKeyDown(e) {
      const target = e.target;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isTyping && e.code !== 'F9' && e.code !== 'Escape') return;
      if (e.code === (settings.panicKey || 'Backquote')) {
        e.preventDefault();
        if ((settings.panicMode || 'decoy') === 'redirect') {
          const safePanicUrl = sanitizeUrl(settings.panicUrl) || 'https://classroom.google.com';
          window.location.replace(safePanicUrl);
        } else {
          setPanicActive((v) => !v);
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [settings.panicEnabled, settings.panicKey, settings.panicMode, settings.panicUrl]);

  useEffect(() => {
    saveJsonStorage('rv_custom_games_v1', customGames);
  }, [customGames]);

  useEffect(() => {
    saveJsonStorage('rv_videos_v1', videos);
  }, [videos]);

  useEffect(() => {
    saveJsonStorage('rv_playlists_v1', playlists);
  }, [playlists]);

  useEffect(() => {
    saveJsonStorage('rv_favorites_v1', localFavorites);
  }, [localFavorites]);

  const effectiveFavorites = useMemo(() => {
    if (user && Array.isArray(userProfile?.favoriteIds)) {
      return userProfile.favoriteIds;
    }
    return localFavorites;
  }, [user, userProfile, localFavorites]);

  async function handleToggleFavorite(itemId) {
    if (!itemId) return;
    playUiSound(settings.soundFx);
    const exists = effectiveFavorites.includes(itemId);
    const next = exists
      ? effectiveFavorites.filter((id) => id !== itemId)
      : [itemId, ...effectiveFavorites].slice(0, 200);
    setLocalFavorites(next);
    if (user?.uid) {
      await updateUserProfileDoc(user.uid, { favoriteIds: next }).catch(() => {});
    }
  }

  function triggerPanicAction() {
    if ((settings.panicMode || 'decoy') === 'redirect') {
      const safePanicUrl = sanitizeUrl(settings.panicUrl) || 'https://classroom.google.com';
      window.location.replace(safePanicUrl);
    } else {
      setPanicActive(true);
    }
  }

  function handleNavClick(tabId) {
    if (tabId === 'dev' && !isOwner) return;
    playUiSound(settings.soundFx);
    setActiveTab(tabId);
  }

  function handleOpenInProxy(url) {
    if (!url) return;
    const resolved = url.startsWith('/') ? `${window.location.origin}${url}` : url;
    setProxyJumpRequest({ url: resolved, nonce: Date.now() });
    setActiveTab('browser');
  }

  function handleAddCustomGame(game) {
    setCustomGames((prev) => [game, ...prev]);
    if (user?.uid && !game.htmlDoc) {
      saveUserCustomGame(user.uid, game).catch(() => {});
    }
  }

  function handleDeleteCustomGame(id) {
    setCustomGames((prev) => prev.filter((g) => g.id !== id));
    if (user?.uid) {
      deleteUserCustomGame(user.uid, id).catch(() => {});
    }
  }

  function handleImportCustomGames(imported) {
    setCustomGames((prev) => {
      const existingIds = new Set(prev.map((g) => g.id));
      const fresh = imported.filter((g) => !existingIds.has(g.id));
      if (user?.uid) {
        fresh.forEach((g) => {
          if (!g.htmlDoc) saveUserCustomGame(user.uid, g).catch(() => {});
        });
      }
      return [...fresh, ...prev];
    });
  }

  function handleAddVideo(video, playlistId) {
    setVideos((prev) => [video, ...prev]);
    if (user?.uid) {
      saveUserVideo(user.uid, video).catch(() => {});
    }
    if (playlistId) {
      setPlaylists((prev) =>
        prev.map((pl) => {
          if (pl.id !== playlistId) return pl;
          const updated = { ...pl, videoIds: [video.id, ...pl.videoIds] };
          if (user?.uid) saveUserPlaylist(user.uid, updated).catch(() => {});
          return updated;
        })
      );
    }
  }

  function handleDeleteVideo(videoId) {
    setVideos((prev) => prev.filter((v) => v.id !== videoId));
    if (user?.uid) {
      deleteUserVideo(user.uid, videoId).catch(() => {});
    }
    setPlaylists((prev) =>
      prev.map((pl) => {
        const updated = { ...pl, videoIds: pl.videoIds.filter((id) => id !== videoId) };
        if (user?.uid && updated.videoIds.length !== pl.videoIds.length) {
          saveUserPlaylist(user.uid, updated).catch(() => {});
        }
        return updated;
      })
    );
  }

  function handleCreatePlaylist(name) {
    const id = `pl-${Date.now()}`;
    const created = { id, name, description: 'Custom playlist', videoIds: [] };
    setPlaylists((prev) => [...prev, created]);
    if (user?.uid) {
      saveUserPlaylist(user.uid, created).catch(() => {});
    }
    return id;
  }

  function handleDeletePlaylist(playlistId) {
    setPlaylists((prev) => prev.filter((pl) => pl.id !== playlistId));
    if (user?.uid) {
      deleteUserPlaylist(user.uid, playlistId).catch(() => {});
    }
  }

  function handleToggleVideoInPlaylist(playlistId, videoId) {
    setPlaylists((prev) =>
      prev.map((pl) => {
        if (pl.id !== playlistId) return pl;
        const exists = pl.videoIds.includes(videoId);
        const updated = {
          ...pl,
          videoIds: exists
            ? pl.videoIds.filter((id) => id !== videoId)
            : [...pl.videoIds, videoId],
        };
        if (user?.uid) saveUserPlaylist(user.uid, updated).catch(() => {});
        return updated;
      })
    );
  }

  function handleMoveVideoInPlaylist(playlistId, videoId, direction) {
    setPlaylists((prev) =>
      prev.map((pl) => {
        if (pl.id !== playlistId) return pl;
        const idx = pl.videoIds.indexOf(videoId);
        if (idx === -1) return pl;
        const targetIdx = idx + direction;
        if (targetIdx < 0 || targetIdx >= pl.videoIds.length) return pl;
        const nextIds = [...pl.videoIds];
        const [item] = nextIds.splice(idx, 1);
        nextIds.splice(targetIdx, 0, item);
        const updated = { ...pl, videoIds: nextIds };
        if (user?.uid) saveUserPlaylist(user.uid, updated).catch(() => {});
        return updated;
      })
    );
  }

  function handleExportVault() {
    const backup = {
      exportedAt: new Date().toISOString(),
      settings,
      customGames,
      videos,
      playlists,
      favorites: effectiveFavorites,
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'retrovault-backup.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleImportVault(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result || '{}'));
        if (data.settings) setSettings((prev) => ({ ...prev, ...data.settings }));
        if (Array.isArray(data.customGames)) setCustomGames(data.customGames);
        if (Array.isArray(data.videos)) setVideos(data.videos);
        if (Array.isArray(data.playlists)) setPlaylists(data.playlists);
        if (Array.isArray(data.favorites)) setLocalFavorites(data.favorites);
      } catch {
        // Ignore invalid backup file
      }
    };
    reader.readAsText(file);
  }

  function handleResetVault() {
    setCustomGames([]);
    setVideos(initialVideosData.videos);
    setPlaylists(initialVideosData.playlists);
    setLocalFavorites([]);
    setSettings(DEFAULT_SETTINGS);
  }

  // Merge Global Owner Overrides with Base JSON Catalogs
  const hiddenGameIdsSet = useMemo(
    () => new Set(siteConfig?.hiddenGameIds || []),
    [siteConfig?.hiddenGameIds]
  );
  const hiddenEmulatorIdsSet = useMemo(
    () => new Set(siteConfig?.hiddenEmulatorIds || []),
    [siteConfig?.hiddenEmulatorIds]
  );

  const mergedGames = useMemo(
    () =>
      mergeCatalogGames(
        initialGames,
        'games',
        gameOverrides,
        hiddenGameIdsSet,
        siteConfig?.featuredGameId
      ),
    [gameOverrides, hiddenGameIdsSet, siteConfig?.featuredGameId]
  );

  const mergedFnf = useMemo(
    () =>
      mergeCatalogGames(
        initialFnfGames,
        'fnf',
        gameOverrides,
        hiddenGameIdsSet,
        siteConfig?.featuredGameId
      ),
    [gameOverrides, hiddenGameIdsSet, siteConfig?.featuredGameId]
  );

  const mergedFnaf = useMemo(
    () =>
      mergeCatalogGames(
        initialFnafGames,
        'fnaf',
        gameOverrides,
        hiddenGameIdsSet,
        siteConfig?.featuredGameId
      ),
    [gameOverrides, hiddenGameIdsSet, siteConfig?.featuredGameId]
  );

  const mergedSystems = useMemo(() => {
    const overrideById = new Map();
    emulatorOverrides.forEach((o) => {
      if (o && o.id) overrideById.set(o.id, o);
    });

    return initialRoms.systems.map((sys) => {
      const baseIds = new Set(sys.games.map((g) => g.id));
      const nextGames = [];

      emulatorOverrides
        .filter(
          (o) =>
            o &&
            o.systemId === sys.id &&
            o.mode === 'custom' &&
            o.published !== false &&
            !o.hidden &&
            !hiddenEmulatorIdsSet.has(o.id) &&
            !baseIds.has(o.id)
        )
        .forEach((o) => {
          nextGames.push({ ...o, cover: o.poster || '' });
        });

      sys.games.forEach((g) => {
        const ov = overrideById.get(g.id);
        if (ov) {
          if (ov.hidden || hiddenEmulatorIdsSet.has(g.id)) return;
          nextGames.push({
            ...g,
            ...ov,
            cover: ov.poster || g.cover || '',
          });
        } else if (!hiddenEmulatorIdsSet.has(g.id)) {
          nextGames.push(g);
        }
      });

      return { ...sys, games: nextGames };
    });
  }, [emulatorOverrides, hiddenEmulatorIdsSet]);

  const isWin98 = settings.theme === 'win98';
  const customFnfGames = customGames.filter(isFnfCustomGame);
  const customFnafGames = customGames.filter((g) => !isFnfCustomGame(g) && isFnafCustomGame(g));
  const customArcadeGames = customGames.filter((g) => !isFnfCustomGame(g) && !isFnafCustomGame(g));

  const siteWordmark = siteConfig?.siteName || 'RetroVault';
  const disclaimerCopy =
    siteConfig?.disclaimerText ||
    'Disclaimer: This website was created with the use of AI for educational and entertainment purposes only and is not done to cause any harm.';

  // Instant Study Decoy Overlay when Panic Key is triggered in 'decoy' mode
  if (panicActive) {
    return (
      <div className="min-h-screen bg-white p-8 font-sans text-slate-900">
        <div className="mx-auto max-w-3xl space-y-6">
          <div className="flex items-center justify-between border-b border-slate-200 pb-4">
            <div>
              <h1 className="text-xl font-semibold text-slate-800">
                AP World History &amp; Algebra II — Unit 5 Study Outline
              </h1>
              <p className="text-xs text-slate-500">Last edited just now · Saved to Drive</p>
            </div>
            <button
              type="button"
              onClick={() => setPanicActive(false)}
              className="rounded border border-slate-300 px-3 py-1 text-xs text-slate-500 hover:bg-slate-100"
            >
              Restore Session
            </button>
          </div>
          <div className="space-y-4 text-sm leading-relaxed text-slate-700">
            <h2 className="font-semibold text-slate-900">1. Polynomial Identities &amp; Factoring</h2>
            <p>
              Recall the difference of cubes factorization: a³ − b³ = (a − b)(a² + ab + b²). Verify
              roots using synthetic division before sketching end behavior along the coordinate plane.
            </p>
            <h2 className="font-semibold text-slate-900">2. Industrialization Primary Sources</h2>
            <p>
              Compare maritime trade tariffs between 1750 and 1900 across Atlantic and Indian Ocean
              ports. Summarize key technological transitions in steam locomotion and telegraph relays.
            </p>
            <div className="rounded border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
              Tip: Press your configured Panic Key again anytime to return to your session.
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`min-h-screen transition-colors ${
        isWin98
          ? 'bg-[#008080] text-black pb-14'
          : 'bg-slate-50 text-slate-900 dark:bg-[#0b0f17] dark:text-slate-100'
      }`}
    >
      {/* Top Bar Contract: 3 zones separated cleanly */}
      <header
        className={`sticky top-0 z-40 border-b ${
          isWin98
            ? 'win98-surface border-b-2'
            : 'border-slate-200 bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-[#0b0f17]/95'
        }`}
      >
        <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-6 px-6 py-3.5">
          {/* Zone 1: Single-line Brand wordmark */}
          <a
            href="#games"
            onClick={(e) => {
              e.preventDefault();
              handleNavClick('games');
            }}
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            {siteWordmark}
          </a>

          {/* Zone 2: Single-line nav links (+ Dev strictly for verified owner) */}
          <nav className="flex items-center gap-5 overflow-x-auto text-sm font-medium">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              const isDevItem = item.id === 'dev';
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className={`inline-flex items-center gap-1 whitespace-nowrap shrink-0 pb-0.5 transition-colors ${
                    active
                      ? 'border-b-2 border-amber-600 font-semibold text-slate-900 dark:border-amber-400 dark:text-white'
                      : isDevItem
                        ? 'text-amber-600 hover:text-amber-700 dark:text-amber-400 dark:hover:text-amber-300'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {isDevItem ? <Wrench className="h-3.5 w-3.5" /> : null}
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Account + Quick Panic (if enabled) + Add Game */}
          <div className="flex items-center gap-2.5 shrink-0">
            {settings.panicEnabled ? (
              <button
                type="button"
                onClick={triggerPanicAction}
                title="Trigger Panic Cloak"
                className="win98-button rounded-lg border border-slate-300 bg-white p-2 text-slate-600 hover:text-amber-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              >
                <EyeOff className="h-3.5 w-3.5" />
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => setAccountModalOpen(true)}
              className="win98-button inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:border-amber-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 whitespace-nowrap shrink-0"
            >
              {user ? (
                <>
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="h-4 w-4 rounded-full object-cover"
                    />
                  ) : (
                    <User className="h-3.5 w-3.5 text-amber-500" />
                  )}
                  <span className="max-w-[110px] truncate">
                    {userProfile?.displayName || user.displayName || 'Account'}
                  </span>
                  {isOwner ? <Shield className="h-3 w-3 text-amber-500" /> : null}
                </>
              ) : (
                <>
                  <LogIn className="h-3.5 w-3.5 text-amber-500" />
                  Sign In
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                if (activeTab !== 'fnf' && activeTab !== 'fnaf') {
                  setActiveTab('games');
                }
                setAddGameModalOpen(true);
              }}
              className="win98-button rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-amber-700 whitespace-nowrap shrink-0"
            >
              Add Game
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="mx-auto max-w-[1360px] px-6 py-8">
        {siteConfig?.announcementEnabled && siteConfig?.announcementText ? (
          <div className="win98-surface mb-6 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs font-medium text-amber-900 dark:text-amber-200">
            {siteConfig.announcementText}
          </div>
        ) : null}

        {activeTab === 'games' ? (
          <GamesVault
            key="games-vault"
            mode="games"
            games={mergedGames}
            customGames={customArcadeGames}
            onAddCustomGame={handleAddCustomGame}
            onDeleteCustomGame={handleDeleteCustomGame}
            onImportCustomGames={handleImportCustomGames}
            onOpenInProxy={handleOpenInProxy}
            settings={settings}
            addModalOpen={addGameModalOpen}
            setAddModalOpen={setAddGameModalOpen}
            favoriteIds={effectiveFavorites}
            onToggleFavorite={handleToggleFavorite}
          />
        ) : null}

        {activeTab === 'fnf' ? (
          <GamesVault
            key="fnf-vault"
            mode="fnf"
            games={mergedFnf}
            customGames={customFnfGames}
            onAddCustomGame={handleAddCustomGame}
            onDeleteCustomGame={handleDeleteCustomGame}
            onImportCustomGames={handleImportCustomGames}
            onOpenInProxy={handleOpenInProxy}
            settings={settings}
            addModalOpen={addGameModalOpen}
            setAddModalOpen={setAddGameModalOpen}
            favoriteIds={effectiveFavorites}
            onToggleFavorite={handleToggleFavorite}
          />
        ) : null}

        {activeTab === 'fnaf' ? (
          <GamesVault
            key="fnaf-vault"
            mode="fnaf"
            games={mergedFnaf}
            customGames={customFnafGames}
            onAddCustomGame={handleAddCustomGame}
            onDeleteCustomGame={handleDeleteCustomGame}
            onImportCustomGames={handleImportCustomGames}
            onOpenInProxy={handleOpenInProxy}
            settings={settings}
            addModalOpen={addGameModalOpen}
            setAddModalOpen={setAddGameModalOpen}
            favoriteIds={effectiveFavorites}
            onToggleFavorite={handleToggleFavorite}
          />
        ) : null}

        {activeTab === 'emulators' ? (
          <EmulatorHub
            systems={mergedSystems}
            settings={settings}
            favoriteIds={effectiveFavorites}
            onToggleFavorite={handleToggleFavorite}
          />
        ) : null}

        {activeTab === 'videos' ? (
          <VideosHub
            videos={videos}
            playlists={playlists}
            onAddVideo={handleAddVideo}
            onDeleteVideo={handleDeleteVideo}
            onCreatePlaylist={handleCreatePlaylist}
            onDeletePlaylist={handleDeletePlaylist}
            onToggleVideoInPlaylist={handleToggleVideoInPlaylist}
            onMoveVideoInPlaylist={handleMoveVideoInPlaylist}
            settings={settings}
          />
        ) : null}

        {activeTab === 'browser' ? (
          <ProxyBrowser
            jumpRequest={proxyJumpRequest}
            settings={settings}
            defaultHome={siteConfig?.defaultProxyHome}
          />
        ) : null}

        {activeTab === 'settings' ? (
          <SettingsView
            settings={settings}
            onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
            onExportVault={handleExportVault}
            onImportVault={handleImportVault}
            onResetVault={handleResetVault}
            onTriggerPanic={triggerPanicAction}
            user={user}
            profile={userProfile}
            isOwner={isOwner}
            onOpenAccount={() => setAccountModalOpen(true)}
          />
        ) : null}

        {activeTab === 'dev' && isOwner ? (
          <DevPanel
            user={user}
            baseGames={initialGames}
            baseFnf={initialFnfGames}
            baseFnaf={initialFnafGames}
            baseSystems={initialRoms.systems}
            gameOverrides={gameOverrides}
            emulatorOverrides={emulatorOverrides}
            siteConfig={siteConfig}
            settings={settings}
          />
        ) : null}
      </main>

      {/* AI Creation & Non-Harmful Purpose Disclaimer (visible in all themes) */}
      <div className="mx-auto max-w-[1360px] px-6 pb-4">
        <div
          className={
            isWin98
              ? 'win98-surface px-3 py-2 text-xs text-black'
              : 'rounded-lg border border-slate-200 bg-white/80 px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300'
          }
        >
          {disclaimerCopy}
        </div>
      </div>

      {/* Classic Windows 98 Taskbar when Win98 Theme is active */}
      {isWin98 ? (
        <footer className="win98-surface fixed bottom-0 left-0 right-0 z-40 flex items-center justify-between px-2 py-1">
          <div className="flex items-center gap-2 overflow-x-auto">
            <button
              type="button"
              onClick={() => handleNavClick('settings')}
              className="win98-button px-3 py-1 text-xs font-bold"
            >
              Start
            </button>
            <div className="h-5 w-px bg-[#808080]" />
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`win98-button px-3 py-1 text-xs whitespace-nowrap ${
                  activeTab === item.id ? 'win98-button-active font-bold' : ''
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setSettings((prev) => ({ ...prev, theme: 'dark' }))}
            className="win98-inset px-2.5 py-0.5 text-[11px] whitespace-nowrap"
          >
            Switch to Dark Theme
          </button>
        </footer>
      ) : (
        <footer className="mx-auto max-w-[1360px] border-t border-slate-200 px-6 py-6 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <span>
              {siteWordmark} Arcade · {siteConfig?.tagline || 'GitHub HTML5 Games, WebAssembly Consoles & Web Proxy'}
            </span>
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() =>
                  setSettings((prev) => ({
                    ...prev,
                    theme: prev.theme === 'dark' ? 'light' : 'dark',
                  }))
                }
                className="hover:text-slate-900 dark:hover:text-white"
              >
                {settings.theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
              </button>
              <button
                type="button"
                onClick={() => setSettings((prev) => ({ ...prev, theme: 'win98' }))}
                className="hover:text-slate-900 dark:hover:text-white"
              >
                Windows 98 Style
              </button>
            </div>
          </div>
        </footer>
      )}

      {/* Account & Profile Modal */}
      <AccountModal
        open={accountModalOpen}
        onClose={() => setAccountModalOpen(false)}
        user={user}
        profile={userProfile}
        isOwner={isOwner}
        authLoading={authLoading}
        onSignIn={signInWithGoogleAccount}
        onSignOut={async () => {
          await signOutAccount();
          if (activeTab === 'dev') setActiveTab('games');
        }}
        onSaveProfile={async (patch) => {
          if (user?.uid) await updateUserProfileDoc(user.uid, patch);
        }}
        onOpenDevTab={() => {
          if (isOwner) setActiveTab('dev');
        }}
        stats={{
          favorites: effectiveFavorites.length,
          customGames: customGames.length,
          videos: videos.length,
          playlists: playlists.length,
        }}
        settings={settings}
      />
    </div>
  );
}
