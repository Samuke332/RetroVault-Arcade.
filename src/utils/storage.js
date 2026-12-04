export function loadJsonStorage(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (parsed === null || parsed === undefined) return fallback;
    if (Array.isArray(fallback) && !Array.isArray(parsed)) return fallback;
    return parsed;
  } catch {
    return fallback;
  }
}

export function saveJsonStorage(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function sanitizeUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
  } catch {
    return '';
  }
  return '';
}

export function convertGithubUrlToPlayable(rawUrl) {
  const safe = sanitizeUrl(rawUrl);
  if (!safe) return '';
  // Convert https://github.com/owner/repo/blob/branch/path/to/file.html -> /api/gh-game/owner/repo/branch/path/to/file.html
  const blobMatch = safe.match(
    /^https?:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/blob\/([A-Za-z0-9_.-]+)\/(.+)$/
  );
  if (blobMatch) {
    const [, owner, repo, branch, filePath] = blobMatch;
    return `/api/gh-game/${owner}/${repo}/${branch}/${filePath}`;
  }
  // Convert https://raw.githubusercontent.com/owner/repo/branch/path -> /api/gh-game/owner/repo/branch/path
  const rawMatch = safe.match(
    /^https?:\/\/raw\.githubusercontent\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/(?:refs\/heads\/)?([A-Za-z0-9_.-]+)\/(.+)$/
  );
  if (rawMatch) {
    const [, owner, repo, branch, filePath] = rawMatch;
    return `/api/gh-game/${owner}/${repo}/${branch}/${filePath}`;
  }
  return safe;
}

export function parseIframeSnippet(input) {
  const trimmed = (input || '').trim();
  if (!trimmed) return { src: '', iframe: '' };

  if (trimmed.toLowerCase().includes('<iframe')) {
    const srcMatch = trimmed.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
    const extracted = srcMatch ? convertGithubUrlToPlayable(srcMatch[1]) : '';
    if (!extracted) return { src: '', iframe: '' };
    return {
      src: extracted,
      iframe: `<iframe src="${extracted}" title="Custom HTML5 Game" allowfullscreen loading="lazy"></iframe>`,
    };
  }

  const playable = convertGithubUrlToPlayable(trimmed);
  if (!playable) return { src: '', iframe: '' };
  return {
    src: playable,
    iframe: `<iframe src="${playable}" title="Custom HTML5 Game" allowfullscreen loading="lazy"></iframe>`,
  };
}

export function extractYoutubeId(input) {
  if (typeof input !== 'string') return '';
  const trimmed = input.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    const host = url.hostname.replace(/^www\./, '');
    if (host === 'youtu.be') {
      const id = url.pathname.slice(1).split('/')[0];
      return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : '';
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      const v = url.searchParams.get('v');
      if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;
      const parts = url.pathname.split('/').filter(Boolean);
      if (parts.length >= 2 && ['embed', 'shorts', 'live', 'v'].includes(parts[0])) {
        return /^[A-Za-z0-9_-]{11}$/.test(parts[1]) ? parts[1] : '';
      }
    }
  } catch {
    return '';
  }
  return '';
}

let audioCtx = null;

export function playUiSound(enabled, type = 'click') {
  if (!enabled || typeof window === 'undefined') return;
  try {
    const Ctx = window.AudioContext || window['webkitAudioContext'];
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type === 'launch' ? 'triangle' : 'square';
    const now = audioCtx.currentTime;
    if (type === 'launch') {
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(660, now + 0.08);
      gain.gain.setValueAtTime(0.03, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.15);
    } else {
      osc.frequency.setValueAtTime(520, now);
      gain.gain.setValueAtTime(0.02, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.05);
    }
  } catch {
    // Audio playback optional
  }
}

// IndexedDB persistence for Emulator Save States
const DB_NAME = 'retrovault_states_v1';
const STORE_NAME = 'save_states';

function openStateDb() {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveStateToDb(gameId, slot, bytes, title) {
  const db = await openStateDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.put({
      key: `${gameId}::${slot}`,
      gameId,
      slot,
      title,
      updatedAt: new Date().toISOString(),
      bytes: bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes),
    });
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

export async function listStatesForGame(gameId) {
  const db = await openStateDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => {
      const rows = (req.result || []).filter((r) => r.gameId === gameId);
      resolve(rows);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function loadStateFromDb(gameId, slot) {
  const db = await openStateDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(`${gameId}::${slot}`);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteStateFromDb(gameId, slot) {
  const db = await openStateDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(`${gameId}::${slot}`);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}
