import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  RotateCw,
  Home,
  Plus,
  X,
  Shield,
  Globe,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { playUiSound, sanitizeUrl } from '../utils/storage.js';

const DEFAULT_HOME = 'https://www.bing.com/';

const BOOKMARKS = [
  { label: 'Bing Search', url: 'https://www.bing.com/' },
  { label: 'Internet Archive', url: 'https://archive.org/' },
  { label: 'GitHub Explore', url: 'https://github.com/explore' },
  { label: 'Frickbear 3 Port', url: 'https://reeyuki.github.io/frickbears3port/' },
  { label: 'FNaF HTML5 Hub', url: 'https://irv77.github.io/hd_fnaf/1/' },
  { label: 'DuckDuckGo Lite', url: 'https://lite.duckduckgo.com/lite/' },
];

function normalizeAddress(input, searchEngine = 'bing', homeFallback = DEFAULT_HOME) {
  const trimmed = input.trim();
  if (!trimmed) return homeFallback;
  if (/^https?:\/\//i.test(trimmed)) {
    return sanitizeUrl(trimmed) || homeFallback;
  }
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(trimmed)) {
    return sanitizeUrl(`https://${trimmed}`) || homeFallback;
  }
  const encoded = encodeURIComponent(trimmed);
  if (searchEngine === 'duckduckgo') {
    return `https://lite.duckduckgo.com/lite/?q=${encoded}`;
  }
  if (searchEngine === 'wikipedia') {
    return `https://en.wikipedia.org/wiki/Special:Search?search=${encoded}`;
  }
  if (searchEngine === 'archive') {
    return `https://archive.org/search?query=${encoded}`;
  }
  return `https://www.bing.com/search?q=${encoded}`;
}

export default function ProxyBrowser({ jumpRequest, settings, defaultHome }) {
  const effectiveHome = sanitizeUrl(defaultHome) || DEFAULT_HOME;
  const startUrl = jumpRequest?.url || effectiveHome;
  const startIsLocal = startUrl.startsWith(window.location.origin);
  const [tabs, setTabs] = useState(() => [
    {
      id: 'tab-1',
      title: startIsLocal ? 'Arcade Frame' : 'Proxy Home',
      url: startUrl,
      history: [startUrl],
      historyIndex: 0,
      preferProxy: settings.proxyMode !== 'direct',
      reloadNonce: 0,
    },
  ]);
  const [activeTabId, setActiveTabId] = useState('tab-1');
  const [addressInput, setAddressInput] = useState(startUrl);
  const [fullscreen, setFullscreen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const handledNonceRef = useRef(jumpRequest?.nonce || null);

  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0];

  // Sync external "Open in Proxy" jumps from GamesVault
  useEffect(() => {
    if (!jumpRequest?.url || !jumpRequest?.nonce) return;
    if (handledNonceRef.current === jumpRequest.nonce) return;
    handledNonceRef.current = jumpRequest.nonce;
    navigateTab(activeTabId, jumpRequest.url, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpRequest?.nonce]);

  useEffect(() => {
    if (activeTab) {
      setAddressInput(activeTab.url);
    }
  }, [activeTab?.id, activeTab?.url]);

  // Listen to RV_PROXY_NAV link clicks & RV_PROXY_TITLE updates from inside proxied HTML pages
  useEffect(() => {
    function onMessage(event) {
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'RV_PROXY_NAV' && typeof msg.url === 'string') {
        const safe = sanitizeUrl(msg.url);
        if (safe) {
          navigateTab(activeTabId, safe, true);
        }
      } else if (msg.type === 'RV_PROXY_TITLE' && typeof msg.title === 'string' && msg.title.trim()) {
        const cleanTitle = msg.title.trim().slice(0, 48);
        setTabs((prev) =>
          prev.map((tab) => (tab.id === activeTabId ? { ...tab, title: cleanTitle } : tab))
        );
      }
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTabId]);

  function getHostLabel(urlStr) {
    try {
      return new URL(urlStr).hostname.replace(/^www\./, '');
    } catch {
      return 'Proxy Page';
    }
  }

  function navigateTab(tabId, rawTarget, pushHistory = true) {
    const normalized = normalizeAddress(rawTarget, settings?.searchEngine, effectiveHome);
    setAddressInput(normalized);
    setIsLoading(true);
    setTabs((prev) =>
      prev.map((tab) => {
        if (tab.id !== tabId) return tab;
        const sliced = pushHistory ? tab.history.slice(0, tab.historyIndex + 1) : tab.history;
        const nextHistory = pushHistory ? [...sliced, normalized] : sliced;
        return {
          ...tab,
          title: getHostLabel(normalized),
          url: normalized,
          history: nextHistory,
          historyIndex: pushHistory ? nextHistory.length - 1 : tab.historyIndex,
          reloadNonce: tab.reloadNonce + 1,
        };
      })
    );
  }

  function stepHistory(delta) {
    if (!activeTab) return;
    const nextIdx = activeTab.historyIndex + delta;
    if (nextIdx < 0 || nextIdx >= activeTab.history.length) return;
    const nextUrl = activeTab.history[nextIdx];
    setAddressInput(nextUrl);
    setIsLoading(true);
    setTabs((prev) =>
      prev.map((tab) =>
        tab.id === activeTab.id
          ? {
              ...tab,
              title: getHostLabel(nextUrl),
              url: nextUrl,
              historyIndex: nextIdx,
              reloadNonce: tab.reloadNonce + 1,
            }
          : tab
      )
    );
  }

  function addTab() {
    playUiSound(settings.soundFx);
    const id = `tab-${Date.now()}`;
    setIsLoading(true);
    setTabs((prev) => [
      ...prev,
      {
        id,
        title: 'Proxy Home',
        url: effectiveHome,
        history: [effectiveHome],
        historyIndex: 0,
        preferProxy: settings.proxyMode !== 'direct',
        reloadNonce: 0,
      },
    ]);
    setActiveTabId(id);
  }

  function closeTab(id) {
    if (tabs.length === 1) return;
    const remaining = tabs.filter((t) => t.id !== id);
    setTabs(remaining);
    if (activeTabId === id) {
      setActiveTabId(remaining[remaining.length - 1].id);
    }
  }

  const isLocalGameFrame = activeTab?.url?.startsWith(window.location.origin);
  const usingProxyNow = Boolean(activeTab && activeTab.preferProxy && !isLocalGameFrame);
  const frameSrc = activeTab
    ? usingProxyNow
      ? `/api/proxy?url=${encodeURIComponent(activeTab.url)}`
      : activeTab.url
    : '';

  return (
    <div
      className={`win98-surface overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 ${
        fullscreen ? 'fixed inset-3 z-50 flex flex-col shadow-2xl' : 'flex flex-col'
      }`}
    >
      {/* Browser Tabs Strip */}
      <div className="win98-titlebar flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-100 px-3 pt-2 dark:border-slate-800 dark:bg-slate-950">
        <div className="flex flex-1 items-center gap-1 overflow-x-auto pb-1">
          {tabs.map((tab) => {
            const active = tab.id === activeTabId;
            return (
              <div
                key={tab.id}
                className={`win98-button group flex max-w-[200px] items-center gap-2 rounded-t-lg border px-3 py-1.5 text-xs ${
                  active
                    ? 'win98-button-active border-slate-200 bg-white font-semibold text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-white'
                    : 'border-transparent bg-slate-200/70 text-slate-600 hover:bg-slate-200 dark:bg-slate-800/60 dark:text-slate-300'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveTabId(tab.id)}
                  className="truncate text-left"
                >
                  {tab.title}
                </button>
                {tabs.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => closeTab(tab.id)}
                    aria-label={`Close ${tab.title}`}
                    className="rounded p-0.5 text-slate-400 hover:text-rose-600"
                  >
                    <X className="h-3 w-3" />
                  </button>
                ) : null}
              </div>
            );
          })}
          <button
            type="button"
            onClick={addTab}
            aria-label="New browser tab"
            className="win98-button rounded-md p-1.5 text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => setFullscreen((f) => !f)}
          className="win98-button mb-1 inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          {fullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          {fullscreen ? 'Exit' : 'Expand'}
        </button>
      </div>

      {/* Navigation & Address Bar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-3 py-2.5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={!activeTab || activeTab.historyIndex <= 0}
            onClick={() => stepHistory(-1)}
            aria-label="Back"
            className="win98-button rounded-md border border-slate-200 p-1.5 text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={!activeTab || activeTab.historyIndex >= activeTab.history.length - 1}
            onClick={() => stepHistory(1)}
            aria-label="Forward"
            className="win98-button rounded-md border border-slate-200 p-1.5 text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
          >
            <ArrowRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Reload"
            onClick={() => {
              setIsLoading(true);
              setTabs((prev) =>
                prev.map((t) => (t.id === activeTabId ? { ...t, reloadNonce: t.reloadNonce + 1 } : t))
              );
            }}
            className="win98-button rounded-md border border-slate-200 p-1.5 text-slate-700 dark:border-slate-700 dark:text-slate-200"
          >
            <RotateCw className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Home"
            onClick={() => navigateTab(activeTabId, effectiveHome, true)}
            className="win98-button rounded-md border border-slate-200 p-1.5 text-slate-700 dark:border-slate-700 dark:text-slate-200"
          >
            <Home className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            navigateTab(activeTabId, addressInput, true);
          }}
          className="flex min-w-[220px] flex-1 items-center gap-2"
        >
          <input
            type="text"
            value={addressInput}
            onChange={(e) => setAddressInput(e.target.value)}
            placeholder="Enter URL (https://...) or search term..."
            className="win98-inset w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-amber-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
          <button
            type="submit"
            className="win98-button rounded-lg bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 whitespace-nowrap shrink-0"
          >
            Go
          </button>
        </form>

        <button
          type="button"
          onClick={() => {
            setIsLoading(true);
            setTabs((prev) =>
              prev.map((t) =>
                t.id === activeTabId ? { ...t, preferProxy: !t.preferProxy, reloadNonce: t.reloadNonce + 1 } : t
              )
            );
          }}
          className={`win98-button inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
            usingProxyNow
              ? 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
              : 'border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
          }`}
        >
          {usingProxyNow ? <Shield className="h-3.5 w-3.5" /> : <Globe className="h-3.5 w-3.5" />}
          {isLocalGameFrame ? 'Local Arcade Frame' : usingProxyNow ? 'Server Proxy' : 'Direct Frame'}
        </button>
      </div>

      {/* Bookmarks Bar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-1.5 dark:border-slate-800 dark:bg-slate-950">
        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Bookmarks:</span>
        {BOOKMARKS.map((bm) => (
          <button
            key={bm.url}
            type="button"
            onClick={() => navigateTab(activeTabId, bm.url, true)}
            className="win98-button rounded px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            {bm.label}
          </button>
        ))}
      </div>

      {/* Viewport Frame */}
      <div className={`relative w-full bg-white dark:bg-slate-950 ${fullscreen ? 'flex-1' : 'h-[640px]'}`}>
        {isLoading ? (
          <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-0.5 bg-amber-500/80 animate-pulse" />
        ) : null}
        {activeTab ? (
          <iframe
            key={`${activeTab.id}-${activeTab.reloadNonce}-${usingProxyNow ? 'px' : 'dr'}`}
            title={activeTab.title}
            src={frameSrc}
            onLoad={() => setIsLoading(false)}
            sandbox="allow-scripts allow-forms allow-same-origin allow-pointer-lock allow-modals"
            className="h-full w-full border-0"
          />
        ) : null}
      </div>
    </div>
  );
}
