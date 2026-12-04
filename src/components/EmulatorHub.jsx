import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Cpu,
  Play,
  Save,
  FolderOpen,
  FastForward,
  Volume2,
  VolumeX,
  RotateCcw,
  Maximize2,
  Minimize2,
  Gamepad2,
  Keyboard,
  Upload,
  Download,
  Trash2,
  Camera,
  X,
  Search,
  Sparkles,
  PackageCheck,
  Wrench,
  CheckCircle2,
  Heart,
} from 'lucide-react';
import ArtworkPoster from './ArtworkPoster.jsx';
import { applyRomPatch } from '../utils/romPatcher.js';
import {
  deleteStateFromDb,
  listStatesForGame,
  loadJsonStorage,
  loadStateFromDb,
  playUiSound,
  saveJsonStorage,
  saveStateToDb,
} from '../utils/storage.js';

const BASE_ROM_SLOTS = [
  { key: 'red', label: 'Pokémon Red (.gb)', accept: '.gb,.gbc' },
  { key: 'yellow', label: 'Pokémon Yellow (.gb)', accept: '.gb,.gbc' },
  { key: 'crystal', label: 'Pokémon Crystal (.gbc)', accept: '.gbc,.gb' },
  { key: 'firered', label: 'Pokémon FireRed (.gba)', accept: '.gba' },
  { key: 'emerald', label: 'Pokémon Emerald (.gba)', accept: '.gba' },
];

const DEFAULT_KEYBINDS = {
  up: 'ArrowUp',
  down: 'ArrowDown',
  left: 'ArrowLeft',
  right: 'ArrowRight',
  a: 'KeyX',
  b: 'KeyZ',
  x: 'KeyS',
  y: 'KeyA',
  l: 'KeyQ',
  r: 'KeyW',
  start: 'Enter',
  select: 'ShiftRight',
};

const KEYBIND_LABELS = [
  { key: 'up', label: 'D-Pad Up' },
  { key: 'down', label: 'D-Pad Down' },
  { key: 'left', label: 'D-Pad Left' },
  { key: 'right', label: 'D-Pad Right' },
  { key: 'a', label: 'Button A' },
  { key: 'b', label: 'Button B' },
  { key: 'x', label: 'Button X' },
  { key: 'y', label: 'Button Y' },
  { key: 'l', label: 'L Shoulder' },
  { key: 'r', label: 'R Shoulder' },
  { key: 'start', label: 'Start' },
  { key: 'select', label: 'Select' },
];

const EJS_INDEX_MAP = {
  b: 0,
  y: 1,
  select: 2,
  start: 3,
  up: 4,
  down: 5,
  left: 6,
  right: 7,
  a: 8,
  x: 9,
  l: 10,
  r: 11,
};

function buildEjsControlsPayload(keybinds) {
  const player0 = {};
  Object.entries(EJS_INDEX_MAP).forEach(([action, idx]) => {
    const code = keybinds[action] || DEFAULT_KEYBINDS[action];
    player0[idx] = { value: code.toLowerCase() };
  });
  return { 0: player0 };
}

function detectCoreFromFilename(filename) {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.nes') || lower.endsWith('.fds') || lower.endsWith('.unf')) return 'fceumm';
  if (lower.endsWith('.sfc') || lower.endsWith('.smc')) return 'snes9x';
  if (lower.endsWith('.gb') || lower.endsWith('.gbc')) return 'gambatte';
  if (lower.endsWith('.gba')) return 'mgba';
  if (lower.endsWith('.nds') || lower.endsWith('.dsi')) return 'melonds';
  if (lower.endsWith('.z64') || lower.endsWith('.n64') || lower.endsWith('.v64')) return 'mupen64plus_next';
  if (lower.endsWith('.md') || lower.endsWith('.gen')) return 'genesis_plus_gx';
  if (lower.endsWith('.sms')) return 'smsplus';
  if (lower.endsWith('.a26')) return 'stella2014';
  if (lower.endsWith('.iso') || lower.endsWith('.cue') || lower.endsWith('.chd')) return 'pcsx_rearmed';
  if (lower.endsWith('.pbp') || lower.endsWith('.cso')) return 'ppsspp';
  if (lower.endsWith('.nro') || lower.endsWith('.nsp') || lower.endsWith('.xci')) return 'switch-nro';
  return null;
}

function parseLocalNroBuffer(buffer, filename) {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const decoder = new TextDecoder('utf-8');
  const readAscii = (start, len) =>
    Array.from(bytes.slice(start, start + len))
      .map((b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : ''))
      .join('');

  const sizeMb = (buffer.byteLength / (1024 * 1024)).toFixed(2);
  const headerMagic = buffer.byteLength >= 0x20 ? readAscii(0x10, 4) : '';
  const pfsMagic = buffer.byteLength >= 4 ? readAscii(0, 4) : '';

  const info = {
    name: filename,
    sizeMb,
    magic:
      headerMagic === 'NRO0'
        ? 'NRO0 Switch Homebrew (Horizon OS ARM64)'
        : pfsMagic === 'PFS0'
          ? 'PFS0 / NSP Package'
          : 'Switch Binary',
    title: '',
    author: '',
    version: '',
    iconDataUrl: '',
  };

  if (headerMagic !== 'NRO0' || buffer.byteLength < 0x30) {
    return info;
  }

  const nroSize = view.getUint32(0x18, true);
  if (!nroSize || nroSize + 56 > buffer.byteLength) return info;

  const asetMagic = readAscii(nroSize, 4);
  if (asetMagic !== 'ASET') return info;

  const iconOffset = Number(view.getBigUint64(nroSize + 0x08, true));
  const iconSize = Number(view.getBigUint64(nroSize + 0x10, true));
  const nacpOffset = Number(view.getBigUint64(nroSize + 0x18, true));
  const nacpSize = Number(view.getBigUint64(nroSize + 0x20, true));

  if (nacpSize >= 0x3070 && nroSize + nacpOffset + 0x3070 <= buffer.byteLength) {
    const start = nroSize + nacpOffset;
    info.title = decoder.decode(bytes.slice(start, start + 512)).replace(/\0.*$/, '').trim();
    info.author = decoder.decode(bytes.slice(start + 512, start + 768)).replace(/\0.*$/, '').trim();
    info.version = decoder.decode(bytes.slice(start + 0x3060, start + 0x3070)).replace(/\0.*$/, '').trim();
  }

  if (iconSize > 0 && iconSize <= 262144 && nroSize + iconOffset + iconSize <= buffer.byteLength) {
    const iconBytes = bytes.slice(nroSize + iconOffset, nroSize + iconOffset + iconSize);
    let bin = '';
    for (let i = 0; i < iconBytes.length; i += 1) {
      bin += String.fromCharCode(iconBytes[i]);
    }
    info.iconDataUrl = `data:image/jpeg;base64,${btoa(bin)}`;
  }

  return info;
}

function formatMb(bytes) {
  if (!bytes || !Number.isFinite(bytes)) return '';
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function EmulatorHub({ systems, settings, favoriteIds = [], onToggleFavorite }) {
  const [selectedSystemId, setSelectedSystemId] = useState(systems[0]?.id || 'nes');
  const [romSearch, setRomSearch] = useState('');
  const [searchAllSystems, setSearchAllSystems] = useState(false);
  const [activeSession, setActiveSession] = useState(null);
  const [selectedCore, setSelectedCore] = useState('');
  const [fastForward, setFastForward] = useState(false);
  const [muted, setMuted] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [statusNotice, setStatusNotice] = useState('');
  const [runnerKey, setRunnerKey] = useState(0);

  // Switch inspection state
  const [switchInspectLoading, setSwitchInspectLoading] = useState(false);
  const [switchInspection, setSwitchInspection] = useState(null);

  // Save States & Controls
  const [saveSlots, setSaveSlots] = useState([]);
  const [showKeybinds, setShowKeybinds] = useState(false);
  const [keybinds, setKeybinds] = useState(() => loadJsonStorage('rv_emu_keybinds_v1', DEFAULT_KEYBINDS));
  const [listeningAction, setListeningAction] = useState('');
  const [connectedGamepads, setConnectedGamepads] = useState([]);
  const [switchFileInfo, setSwitchFileInfo] = useState(null);

  // Pokémon ROM Hack Patcher state (base ROMs held strictly in-memory in browser)
  const [baseRoms, setBaseRoms] = useState({});
  const [customPatchFile, setCustomPatchFile] = useState(null);
  const [customPatchCore, setCustomPatchCore] = useState('mgba');
  const [customBaseSlot, setCustomBaseSlot] = useState('emerald');
  const [patchingGameId, setPatchingGameId] = useState('');
  const [patchError, setPatchError] = useState('');
  const [lastPatchedBlob, setLastPatchedBlob] = useState(null);

  const iframeRef = useRef(null);
  const pendingBlobRef = useRef(null);
  const quickPatchTargetRef = useRef(null);
  const quickBaseInputRef = useRef(null);

  const currentSystem = useMemo(
    () => systems.find((s) => s.id === selectedSystemId) || systems[0],
    [systems, selectedSystemId]
  );

  const totalRomCount = useMemo(
    () => systems.reduce((acc, s) => acc + s.games.length, 0),
    [systems]
  );

  const catalogEntries = useMemo(() => {
    const q = romSearch.trim().toLowerCase();
    const sourceList = searchAllSystems
      ? systems.flatMap((sys) => sys.games.map((game) => ({ system: sys, game })))
      : (currentSystem?.games || []).map((game) => ({ system: currentSystem, game }));

    if (!q) return sourceList;

    return sourceList.filter(({ system, game }) => {
      const hay = `${game.title} ${game.genre} ${game.description} ${system.name} ${system.fullName}`.toLowerCase();
      if (q === 'pokemon') {
        return (
          hay.includes('pokemon') ||
          hay.includes('pokémon') ||
          hay.includes('pokedamon') ||
          hay.includes('magikarp') ||
          hay.includes('pocket meat') ||
          hay.includes('star beasts') ||
          hay.includes('monster') ||
          hay.includes('creature')
        );
      }
      if (q === 'nintendo') {
        return (
          hay.includes('nintendo') ||
          hay.includes('mario') ||
          hay.includes('zelda') ||
          hay.includes('pokemon') ||
          hay.includes('pokémon') ||
          hay.includes('pokedamon') ||
          hay.includes('magikarp') ||
          hay.includes('donkey kong') ||
          hay.includes('smash') ||
          hay.includes('kirby') ||
          hay.includes('picross') ||
          hay.includes('fire emblem') ||
          hay.includes('dk arcade')
        );
      }
      return hay.includes(q);
    });
  }, [systems, currentSystem, romSearch, searchAllSystems]);

  // Save keybinds
  useEffect(() => {
    saveJsonStorage('rv_emu_keybinds_v1', keybinds);
  }, [keybinds]);

  // Poll Gamepad API when emulator view is active
  useEffect(() => {
    function scanGamepads() {
      if (!navigator.getGamepads) return;
      const pads = Array.from(navigator.getGamepads() || []).filter(Boolean);
      setConnectedGamepads(
        pads.map((p) => ({
          index: p.index,
          id: p.id,
          pressed: p.buttons.filter((b) => b.pressed).length,
        }))
      );
    }
    scanGamepads();
    window.addEventListener('gamepadconnected', scanGamepads);
    window.addEventListener('gamepaddisconnected', scanGamepads);
    const timer = setInterval(scanGamepads, 500);
    return () => {
      window.removeEventListener('gamepadconnected', scanGamepads);
      window.removeEventListener('gamepaddisconnected', scanGamepads);
      clearInterval(timer);
    };
  }, []);

  // Key listener for custom key binding capture
  useEffect(() => {
    if (!listeningAction) return;
    function onKeyDown(e) {
      e.preventDefault();
      e.stopPropagation();
      setKeybinds((prev) => ({ ...prev, [listeningAction]: e.code }));
      setListeningAction('');
      playUiSound(settings.soundFx);
    }
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [listeningAction, settings.soundFx]);

  // Refresh IndexedDB save slots for active game
  async function refreshSlots(gameId) {
    if (!gameId) return;
    try {
      const rows = await listStatesForGame(gameId);
      setSaveSlots(rows);
    } catch {
      setSaveSlots([]);
    }
  }

  // Listen to EmulatorJS iframe messages
  useEffect(() => {
    function onMessage(event) {
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'EJS_READY_FOR_BLOB' && pendingBlobRef.current && iframeRef.current?.contentWindow) {
        iframeRef.current.contentWindow.postMessage(
          { type: 'INIT_BLOB_ROM', buffer: pendingBlobRef.current },
          '*'
        );
      } else if (msg.type === 'EJS_STARTED') {
        setStatusNotice(`Core ${msg.core?.toUpperCase()} running: ${msg.title}`);
      } else if (msg.type === 'EJS_STATE_SAVED' && activeSession) {
        saveStateToDb(activeSession.game.id, msg.slot || 1, msg.state, activeSession.game.title)
          .then(() => {
            refreshSlots(activeSession.game.id);
            setStatusNotice(`Saved state to Slot ${msg.slot || 1}`);
          })
          .catch(() => setStatusNotice('Failed to write save state to IndexedDB.'));
      } else if (msg.type === 'EJS_STATE_LOADED') {
        setStatusNotice(`Loaded state from Slot ${msg.slot || 1}`);
      } else if (msg.type === 'EJS_SCREENSHOT' && msg.dataUrl) {
        const a = document.createElement('a');
        a.href = msg.dataUrl;
        a.download = `${(msg.title || 'screenshot').replace(/[^a-z0-9_-]+/gi, '_')}.png`;
        a.click();
        setStatusNotice('Captured screenshot.');
      }
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [activeSession]);

  // Inspect Switch .nro / .zip binary when Switch deck is opened
  useEffect(() => {
    if (!activeSession?.isSwitchNative || !activeSession?.game?.romUrl) {
      setSwitchInspection(null);
      setSwitchInspectLoading(false);
      return;
    }

    let cancelled = false;
    setSwitchInspectLoading(true);
    setSwitchInspection(null);

    fetch(`/api/switch-inspect?url=${encodeURIComponent(activeSession.game.romUrl)}`)
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        setSwitchInspection(data);
        if (data?.title) {
          setStatusNotice(`Verified NRO0 Binary: ${data.title} ${data.version || ''}`.trim());
        } else if (data?.ok) {
          setStatusNotice(`Verified Switch Release Package (${formatMb(data.totalBytes)})`);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSwitchInspection({ ok: false, error: 'Could not read remote Switch package headers.' });
        }
      })
      .finally(() => {
        if (!cancelled) setSwitchInspectLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeSession]);

  function launchSystemRom(system, game) {
    if (game.patchUrl) {
      handleLaunchPatchedHack(system, game);
      return;
    }

    const coreToUse = game.bootCore || system.core;
    const effectiveSystem =
      systems.find((s) => s.core === coreToUse || s.altCores?.includes(coreToUse)) || system;

    playUiSound(settings.soundFx, 'launch');
    pendingBlobRef.current = null;
    setLastPatchedBlob(null);
    setPatchError('');
    setFastForward(false);
    setMuted(false);
    setFullscreen(Boolean(settings.autoFullscreen));
    setSwitchFileInfo(null);
    setSelectedCore(coreToUse);

    const isSwitchNative = coreToUse === 'switch-nro' || effectiveSystem.id === 'switch';
    setActiveSession({
      system: effectiveSystem,
      game,
      isSwitchNative,
      isLocalBlob: false,
    });
    setStatusNotice(
      isSwitchNative
        ? `Inspecting Nintendo Switch binary: ${game.title}...`
        : `Booting ${game.title} via ${coreToUse.toUpperCase()} core...`
    );
    setRunnerKey((k) => k + 1);
    if (!isSwitchNative) {
      refreshSlots(game.id);
    }
  }

  function bootPatchedBytes({ id, title, genre, description, core, patchedBytes, filename, warning }) {
    const bufferCopy = patchedBytes.buffer.slice(
      patchedBytes.byteOffset,
      patchedBytes.byteOffset + patchedBytes.byteLength
    );
    pendingBlobRef.current = bufferCopy;
    setLastPatchedBlob({ bytes: patchedBytes, filename });

    const matchedSystem =
      systems.find((s) => s.core === core || s.altCores?.includes(core)) || currentSystem;
    setSelectedCore(core);
    setActiveSession({
      system: matchedSystem,
      game: { id, title, genre, year: 'Patched', description },
      isSwitchNative: false,
      isLocalBlob: true,
    });
    setFastForward(false);
    setMuted(false);
    setFullscreen(Boolean(settings.autoFullscreen));
    setSwitchFileInfo(null);
    setRunnerKey((k) => k + 1);
    refreshSlots(id);
    playUiSound(settings.soundFx, 'launch');
    setStatusNotice(
      warning
        ? `Patched ${title} (${warning})`
        : `Patched & booting ${title} on ${core.toUpperCase()} core.`
    );
  }

  async function runPatchForHack(game, baseBuffer) {
    setPatchError('');
    setPatchingGameId(game.id);
    try {
      const qs = new URLSearchParams({ url: game.patchUrl });
      if (game.patchEntry) qs.set('entry', game.patchEntry);
      const res = await fetch(`/api/rom-patch?${qs.toString()}`);
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Patch server returned ${res.status}`);
      }
      const patchBuffer = await res.arrayBuffer();
      const result = applyRomPatch(baseBuffer, patchBuffer);
      const ext = game.outExt || (game.bootCore === 'mgba' ? '.gba' : '.gbc');
      const safeFile = `${game.title.replace(/[^a-z0-9]+/gi, '_')}${ext}`;
      bootPatchedBytes({
        id: game.id,
        title: game.title,
        genre: game.genre,
        description: game.description,
        core: game.bootCore || 'gambatte',
        patchedBytes: result.patchedBytes,
        filename: safeFile,
        warning: result.warning,
      });
    } catch (err) {
      setPatchError(err instanceof Error ? err.message : 'Failed to patch ROM.');
    } finally {
      setPatchingGameId('');
    }
  }

  function handleLaunchPatchedHack(_system, game) {
    const slotKey = game.baseKey;
    const loaded = slotKey ? baseRoms[slotKey] : null;
    if (loaded?.buffer) {
      runPatchForHack(game, loaded.buffer);
      return;
    }
    quickPatchTargetRef.current = game;
    quickBaseInputRef.current?.click();
  }

  function handleQuickBaseSelected(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    const targetGame = quickPatchTargetRef.current;
    quickPatchTargetRef.current = null;
    if (!file || !targetGame) return;

    const reader = new FileReader();
    reader.onload = () => {
      const buf = reader.result;
      if (!(buf instanceof ArrayBuffer)) return;
      if (targetGame.baseKey) {
        setBaseRoms((prev) => ({
          ...prev,
          [targetGame.baseKey]: { name: file.name, buffer: buf },
        }));
      }
      runPatchForHack(targetGame, buf);
    };
    reader.readAsArrayBuffer(file);
  }

  function handleSlotBaseUpload(slotKey, e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const buf = reader.result;
      if (!(buf instanceof ArrayBuffer)) return;
      setBaseRoms((prev) => ({
        ...prev,
        [slotKey]: { name: file.name, buffer: buf },
      }));
      setPatchError('');
      playUiSound(settings.soundFx);
    };
    reader.readAsArrayBuffer(file);
  }

  async function handleRunCustomPatch() {
    if (!customPatchFile) {
      setPatchError('Select a .ips or .bps patch file first.');
      return;
    }
    const baseEntry = baseRoms[customBaseSlot];
    if (!baseEntry?.buffer) {
      setPatchError(`Load a matching base ROM into the ${customBaseSlot.toUpperCase()} slot first.`);
      return;
    }
    setPatchError('');
    setPatchingGameId('custom-patch');
    try {
      const patchBuffer = await customPatchFile.arrayBuffer();
      const result = applyRomPatch(baseEntry.buffer, patchBuffer);
      const baseTitle = customPatchFile.name.replace(/\.(ips|bps)$/i, '');
      const ext = customPatchCore === 'mgba' ? '.gba' : '.gbc';
      bootPatchedBytes({
        id: `custom-hack-${baseTitle}`,
        title: baseTitle,
        genre: `Custom ${result.format} ROM Hack`,
        description: `Patched ${baseEntry.name} with ${customPatchFile.name}`,
        core: customPatchCore,
        patchedBytes: result.patchedBytes,
        filename: `${baseTitle}${ext}`,
        warning: result.warning,
      });
    } catch (err) {
      setPatchError(err instanceof Error ? err.message : 'Failed to apply custom patch.');
    } finally {
      setPatchingGameId('');
    }
  }

  function handleLocalRomUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const detected = detectCoreFromFilename(file.name);
    const targetCore =
      detected && detected !== 'switch-nro'
        ? detected
        : currentSystem.core !== 'switch-nro'
          ? currentSystem.core
          : 'fceumm';

    const reader = new FileReader();
    reader.onload = () => {
      const buffer = reader.result;
      if (!(buffer instanceof ArrayBuffer)) return;

      // Inspect local Nintendo Switch .nro / .nsp / .xci package
      if (detected === 'switch-nro') {
        const parsed = parseLocalNroBuffer(buffer, file.name);
        setSwitchFileInfo(parsed);
        setActiveSession(null);
        setStatusNotice(`Inspected Switch binary: ${parsed.title || file.name}`);
        return;
      }

      pendingBlobRef.current = buffer;
      const localGame = {
        id: `local-${file.name}`,
        title: file.name.replace(/\.[^.]+$/, ''),
        genre: 'Local ROM',
        year: 'User File',
        description: `Loaded locally (${(file.size / 1024).toFixed(1)} KB)`,
      };
      const matchedSystem =
        systems.find((s) => s.core === targetCore || s.altCores?.includes(targetCore)) || currentSystem;
      setSelectedCore(targetCore);
      setActiveSession({
        system: matchedSystem,
        game: localGame,
        isSwitchNative: false,
        isLocalBlob: true,
      });
      setFastForward(false);
      setMuted(false);
      setRunnerKey((k) => k + 1);
      refreshSlots(localGame.id);
      playUiSound(settings.soundFx, 'launch');
    };
    reader.readAsArrayBuffer(file);
  }

  function sendEmuCmd(payload) {
    if (iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.postMessage(payload, '*');
    }
  }

  async function handleLoadSlot(slot) {
    if (!activeSession) return;
    const row = await loadStateFromDb(activeSession.game.id, slot);
    if (!row || !row.bytes) {
      setStatusNotice(`Slot ${slot} is empty.`);
      return;
    }
    sendEmuCmd({ type: 'CMD_LOAD_STATE', slot, state: row.bytes });
  }

  async function handleExportSlot(slot) {
    if (!activeSession) return;
    const row = await loadStateFromDb(activeSession.game.id, slot);
    if (!row || !row.bytes) return;
    const blob = new Blob([row.bytes], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeSession.game.id}-slot${slot}.state`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleImportStateFile(e) {
    const file = e.target.files?.[0];
    if (!file || !activeSession) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const buf = reader.result;
      if (!(buf instanceof ArrayBuffer)) return;
      const bytes = new Uint8Array(buf);
      await saveStateToDb(activeSession.game.id, 1, bytes, activeSession.game.title);
      await refreshSlots(activeSession.game.id);
      sendEmuCmd({ type: 'CMD_LOAD_STATE', slot: 1, state: bytes });
      setStatusNotice('Imported save state into Slot 1.');
    };
    reader.readAsArrayBuffer(file);
  }

  const runnerUrl = useMemo(() => {
    if (!activeSession || activeSession.isSwitchNative) return '';
    const params = new URLSearchParams();
    params.set('core', selectedCore || activeSession.system.core);
    params.set('title', activeSession.game.title);
    params.set('ff', String(settings.ffSpeed || 2));
    params.set('controls', JSON.stringify(buildEjsControlsPayload(keybinds)));
    if (activeSession.isLocalBlob) {
      params.set('waitBlob', '1');
    } else {
      const proxiedRom = `/api/rom-proxy?url=${encodeURIComponent(activeSession.game.romUrl)}`;
      params.set('rom', proxiedRom);
    }
    return `/emulator-runner.html?${params.toString()}`;
  }, [activeSession, selectedCore, settings.ffSpeed, keybinds]);

  return (
    <div className="space-y-8">
      {/* Header Banner */}
      <section className="win98-surface overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="grid items-stretch lg:grid-cols-12">
          <div className="flex flex-col justify-between p-6 lg:col-span-8 lg:p-8">
            <div className="space-y-3">
              <div className="text-xs font-medium text-amber-700 dark:text-amber-400">
                WebAssembly Browser Cores · {totalRomCount} Verified Titles Across {systems.length} Systems
              </div>
              <h1 className="max-w-2xl font-display text-3xl font-bold tracking-tight text-slate-900 text-balance dark:text-white">
                Multi-Console Emulator &amp; Cartridge Vault
              </h1>
              <p className="max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Boot real browser-native cores (FCEUmm, Snes9x, Gambatte, mGBA, MelonDS, Mupen64Plus, Genesis Plus GX,
                PCSX ReARMed, PPSSPP) plus inspect &amp; download real Nintendo Switch <span className="font-mono">.nro</span>{' '}
                homebrew releases directly inside this window.
              </p>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <label className="win98-button inline-flex cursor-pointer items-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 whitespace-nowrap shrink-0">
                <Upload className="h-4 w-4" />
                Load Local ROM (.nes, .sfc, .gb, .gba, .nds, .z64, .iso, .pbp, .nro)
                <input
                  type="file"
                  accept=".nes,.sfc,.smc,.gb,.gbc,.gba,.nds,.dsi,.z64,.n64,.v64,.bin,.md,.gen,.sms,.a26,.iso,.cue,.pbp,.cso,.zip,.nro,.nsp,.xci"
                  onChange={handleLocalRomUpload}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                onClick={() => setShowKeybinds((s) => !s)}
                className="win98-button inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
              >
                <Keyboard className="h-4 w-4" />
                {showKeybinds ? 'Hide Key Bindings' : 'Custom Key Bindings'}
              </button>

              <div className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                <Gamepad2 className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                {connectedGamepads.length > 0
                  ? `${connectedGamepads.length} Controller Connected`
                  : 'No Gamepad Detected (Keyboard Active)'}
              </div>
            </div>
          </div>
          <div className="relative min-h-[180px] bg-slate-950 lg:col-span-4">
            <img
              src="/src/assets/images/poster_console_emulation_1796340310536.jpg"
              alt="Classic console cartridges arranged on brushed metal tray"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          </div>
        </div>
      </section>

      {/* Key Bindings & Controller Drawer */}
      {showKeybinds ? (
        <section className="win98-surface rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Custom Keyboard Bindings &amp; Controller Status
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Click any button below and press a new key. Applied automatically on next ROM boot.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setKeybinds(DEFAULT_KEYBINDS)}
              className="win98-button rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Reset Defaults
            </button>
          </div>

          <div className="mt-4 grid gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
            {KEYBIND_LABELS.map((item) => {
              const isListening = listeningAction === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setListeningAction(item.key)}
                  className={`win98-button flex items-center justify-between rounded-lg border px-3 py-2 text-xs transition-colors ${
                    isListening
                      ? 'border-amber-500 bg-amber-50 text-amber-900 dark:bg-amber-950/50 dark:text-amber-300'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  <span className="font-medium">{item.label}</span>
                  <span className="font-mono text-[11px] font-semibold">
                    {isListening ? 'Press key...' : keybinds[item.key]}
                  </span>
                </button>
              );
            })}
          </div>

          {connectedGamepads.length > 0 ? (
            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              {connectedGamepads.map((pad) => (
                <div key={pad.index} className="flex items-center justify-between">
                  <span className="font-medium truncate">{pad.id}</span>
                  <span className="font-mono">Active Buttons: {pad.pressed}</span>
                </div>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Local Switch NRO/NSP Binary Inspector Card */}
      {switchFileInfo ? (
        <section className="win98-surface rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-4">
              {switchFileInfo.iconDataUrl ? (
                <img
                  src={switchFileInfo.iconDataUrl}
                  alt={switchFileInfo.title || switchFileInfo.name}
                  className="h-20 w-20 shrink-0 rounded-lg border border-slate-200 object-cover dark:border-slate-700"
                />
              ) : null}
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Nintendo Switch Package Inspector: {switchFileInfo.title || switchFileInfo.name}
                </h3>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  {switchFileInfo.magic}
                  {switchFileInfo.author ? ` · Publisher: ${switchFileInfo.author}` : ''}
                  {switchFileInfo.version ? ` · v${switchFileInfo.version}` : ''}
                  {` · ${switchFileInfo.sizeMb} MB`}
                </p>
                <p className="mt-2 max-w-2xl text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Native ARM64 Nintendo Switch binaries (.nro / .nsp / .xci) execute on Switch hardware (Atmosphère hbmenu)
                  or desktop Switch runtimes (Ryujinx / Eden) rather than inside browser WebAssembly sandboxes.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSwitchFileInfo(null)}
              className="win98-button rounded p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-300"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </section>
      ) : null}

      {/* Active Emulator / Switch Cartridge Viewport */}
      {activeSession ? (
        <section
          className={`win98-surface overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 ${
            fullscreen ? 'fixed inset-3 z-50 flex flex-col shadow-2xl' : ''
          }`}
        >
          {/* Console Toolbar */}
          <div className="win98-titlebar flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            <div className="min-w-0">
              <div className="truncate font-display text-base font-semibold text-slate-900 dark:text-white">
                {activeSession.game.title}
              </div>
              <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                {activeSession.system.fullName} · Core: {selectedCore} {statusNotice ? `· ${statusNotice}` : ''}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!activeSession.isSwitchNative && activeSession.system.altCores?.length > 1 ? (
                <select
                  value={selectedCore}
                  onChange={(e) => {
                    setSelectedCore(e.target.value);
                    setRunnerKey((k) => k + 1);
                  }}
                  aria-label="Select emulator core"
                  className="win98-inset rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  {activeSession.system.altCores.map((c) => (
                    <option key={c} value={c}>
                      Core: {c}
                    </option>
                  ))}
                </select>
              ) : null}

              {!activeSession.isSwitchNative ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !fastForward;
                      setFastForward(next);
                      sendEmuCmd({ type: 'CMD_TOGGLE_FF', enabled: next });
                    }}
                    className={`win98-button inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                      fastForward
                        ? 'border-amber-500 bg-amber-600 text-white'
                        : 'border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <FastForward className="h-3.5 w-3.5" />
                    {fastForward ? `Fast ${settings.ffSpeed || 2}x` : 'Fast-Forward'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const next = !muted;
                      setMuted(next);
                      sendEmuCmd({ type: 'CMD_SET_MUTE', muted: next });
                    }}
                    className="win98-button inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
                  >
                    {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                    {muted ? 'Unmute' : 'Mute'}
                  </button>

                  <button
                    type="button"
                    onClick={() => sendEmuCmd({ type: 'CMD_SCREENSHOT' })}
                    className="win98-button inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    Shot
                  </button>

                  <button
                    type="button"
                    onClick={() => sendEmuCmd({ type: 'CMD_RESTART' })}
                    className="win98-button inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset
                  </button>
                </>
              ) : null}

              <button
                type="button"
                onClick={() => setFullscreen((f) => !f)}
                className="win98-button inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0"
              >
                {fullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                {fullscreen ? 'Exit' : 'Fullscreen'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveSession(null);
                  setFullscreen(false);
                }}
                className="win98-button inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-700 whitespace-nowrap shrink-0"
              >
                <X className="h-3.5 w-3.5" />
                Power Off
              </button>
            </div>
          </div>

          {/* Emulator Screen OR Nintendo Switch Cartridge Deck */}
          {activeSession.isSwitchNative ? (
            <div className="bg-slate-950 p-6 text-slate-100 lg:p-8">
              <div className="grid gap-6 lg:grid-cols-12">
                {/* Embedded 256x256 Switch Home Menu Icon */}
                <div className="lg:col-span-4">
                  <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
                    {switchInspection?.iconDataUrl ? (
                      <img
                        src={switchInspection.iconDataUrl}
                        alt={switchInspection.title || activeSession.game.title}
                        className="aspect-square w-full object-cover"
                      />
                    ) : (
                      <ArtworkPoster
                        src={activeSession.game.cover}
                        title={activeSession.game.title}
                        subtitle={`Switch · ${activeSession.game.genre}`}
                        aspectClass="aspect-square"
                      />
                    )}
                  </div>
                </div>

                {/* Live NRO0 / NACP Telemetry & Download */}
                <div className="flex flex-col justify-between space-y-5 lg:col-span-8">
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 text-xs font-medium text-rose-400">
                      <PackageCheck className="h-4 w-4" />
                      Nintendo Switch Horizon OS · Real Binary Verification
                    </div>
                    <h3 className="font-display text-2xl font-bold text-white">
                      {switchInspection?.title || activeSession.game.title}
                    </h3>
                    <p className="text-sm leading-relaxed text-slate-300">{activeSession.game.description}</p>

                    <div className="grid gap-3 pt-2 sm:grid-cols-2 lg:grid-cols-4">
                      <div className="rounded-lg border border-slate-800 bg-slate-900 p-3">
                        <div className="text-[11px] text-slate-400">Package Format</div>
                        <div className="mt-1 font-mono text-xs font-semibold text-white">
                          {switchInspectLoading ? 'Reading header...' : switchInspection?.magic || 'Switch ARM64'}
                        </div>
                      </div>
                      <div className="rounded-lg border border-slate-800 bg-slate-900 p-3">
                        <div className="text-[11px] text-slate-400">Developer / Author</div>
                        <div className="mt-1 truncate font-mono text-xs font-semibold text-white">
                          {switchInspectLoading ? 'Scanning NACP...' : switchInspection?.author || 'Open-Source Switch'}
                        </div>
                      </div>
                      <div className="rounded-lg border border-slate-800 bg-slate-900 p-3">
                        <div className="text-[11px] text-slate-400">Version</div>
                        <div className="mt-1 font-mono text-xs font-semibold text-white">
                          {switchInspectLoading ? '...' : switchInspection?.version || activeSession.game.year}
                        </div>
                      </div>
                      <div className="rounded-lg border border-slate-800 bg-slate-900 p-3">
                        <div className="text-[11px] text-slate-400">Binary Size</div>
                        <div className="mt-1 font-mono text-xs font-semibold text-white">
                          {switchInspectLoading
                            ? 'Probing...'
                            : formatMb(switchInspection?.totalBytes) || 'Verified Release'}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div className="rounded-lg border border-slate-800 bg-slate-900/90 p-4 text-xs leading-relaxed text-slate-300">
                      This catalog entry links directly to the authentic Nintendo Switch ARM64 release binary. Standard
                      browser WebAssembly cores cannot execute native Horizon OS{' '}
                      <span className="font-mono">.nro</span> / <span className="font-mono">.nsp</span> machine code
                      in-tab; download the verified package below to launch on modded Switch hardware (Atmosphère
                      hbmenu) or a native emulator (Ryujinx / Eden).
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <a
                        href={`/api/rom-proxy?url=${encodeURIComponent(activeSession.game.romUrl)}&download=1`}
                        className="win98-button inline-flex items-center gap-2 rounded-lg bg-rose-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-rose-500 whitespace-nowrap shrink-0"
                      >
                        <Download className="h-4 w-4" />
                        Download Genuine Switch Package
                      </a>

                      <div className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3.5 py-2 text-xs text-slate-300">
                        <Gamepad2 className="h-4 w-4 text-rose-400" />
                        {connectedGamepads.length > 0
                          ? `Joy-Con / Pad Ready (${connectedGamepads[0].pressed} active inputs)`
                          : 'Connect Pro Controller or Joy-Cons to test'}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className={`relative w-full bg-black ${fullscreen ? 'flex-1' : 'aspect-video min-h-[480px]'}`}>
              <iframe
                ref={iframeRef}
                key={runnerKey}
                title={activeSession.game.title}
                src={runnerUrl}
                allow="autoplay; fullscreen; gamepad"
                allowFullScreen
                className="h-full w-full border-0"
              />
            </div>
          )}

          {/* Save State Slots Bar (Retro / Handheld / 3D EmulatorJS cores) */}
          {!activeSession.isSwitchNative ? (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">Save States:</span>
                {[1, 2, 3, 4, 5].map((slot) => {
                  const saved = saveSlots.find((s) => s.slot === slot);
                  return (
                    <div
                      key={slot}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-900"
                    >
                      <span className="font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                        S{slot}
                      </span>
                      <button
                        type="button"
                        title={`Save to Slot ${slot}`}
                        onClick={() => sendEmuCmd({ type: 'CMD_SAVE_STATE', slot })}
                        className="rounded p-1 text-amber-600 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-950/40"
                      >
                        <Save className="h-3 w-3" />
                      </button>
                      {saved ? (
                        <>
                          <button
                            type="button"
                            title={`Load Slot ${slot}`}
                            onClick={() => handleLoadSlot(slot)}
                            className="rounded p-1 text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
                          >
                            <FolderOpen className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            title={`Export Slot ${slot}`}
                            onClick={() => handleExportSlot(slot)}
                            className="rounded p-1 text-sky-600 hover:bg-sky-50 dark:text-sky-400 dark:hover:bg-sky-950/40"
                          >
                            <Download className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            title={`Delete Slot ${slot}`}
                            onClick={async () => {
                              await deleteStateFromDb(activeSession.game.id, slot);
                              refreshSlots(activeSession.game.id);
                            }}
                            className="rounded p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </>
                      ) : null}
                    </div>
                  );
                })}
              </div>

              <label className="win98-button inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <Upload className="h-3.5 w-3.5" />
                Import .state
                <input type="file" accept=".state,.sav" onChange={handleImportStateFile} className="hidden" />
              </label>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Console Entry Points Shelf */}
      <section className="space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              Console Systems ({systems.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Select a hardware platform to browse its ROM library, or search across all systems.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                playUiSound(settings.soundFx);
                setSearchAllSystems(true);
                setRomSearch((prev) => (prev.toLowerCase() === 'pokemon' ? '' : 'pokemon'));
              }}
              className={`win98-button inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold whitespace-nowrap shrink-0 ${
                romSearch.toLowerCase() === 'pokemon' && searchAllSystems
                  ? 'border-amber-500 bg-amber-600 text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Pokemon &amp; Monster RPGs
            </button>

            <button
              type="button"
              onClick={() => {
                playUiSound(settings.soundFx);
                setSearchAllSystems(true);
                setRomSearch((prev) => (prev.toLowerCase() === 'nintendo' ? '' : 'nintendo'));
              }}
              className={`win98-button inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold whitespace-nowrap shrink-0 ${
                romSearch.toLowerCase() === 'nintendo' && searchAllSystems
                  ? 'border-amber-500 bg-amber-600 text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
              }`}
            >
              <Gamepad2 className="h-3.5 w-3.5" />
              Nintendo Tributes
            </button>

            <button
              type="button"
              onClick={() => {
                playUiSound(settings.soundFx);
                setSearchAllSystems((v) => !v);
              }}
              className={`win98-button rounded-lg border px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 ${
                searchAllSystems
                  ? 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
              }`}
            >
              {searchAllSystems ? 'Searching: All Consoles' : 'Scope: Current Console'}
            </button>

            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={romSearch}
                onChange={(e) => setRomSearch(e.target.value)}
                placeholder={searchAllSystems ? 'Search all ROMs...' : `Filter ${currentSystem?.name || ''} ROMs...`}
                className="win98-inset w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
        </div>

        <div className="grid gap-2.5 grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {systems.map((sys) => {
            const active = sys.id === selectedSystemId && !searchAllSystems;
            return (
              <button
                key={sys.id}
                type="button"
                onClick={() => {
                  playUiSound(settings.soundFx);
                  setSearchAllSystems(false);
                  setSelectedSystemId(sys.id);
                }}
                className={`win98-button flex flex-col items-start rounded-xl border p-3.5 text-left transition-colors ${
                  active
                    ? 'win98-button-active border-amber-500 bg-amber-50/70 dark:border-amber-500 dark:bg-amber-950/30'
                    : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex w-full items-center justify-between">
                  <span className="font-display text-sm font-bold text-slate-900 dark:text-white">
                    {sys.name}
                  </span>
                  <Cpu className="h-3.5 w-3.5 text-slate-400" />
                </div>
                <div className="mt-1 truncate w-full text-[11px] text-slate-500 dark:text-slate-400">
                  {sys.games.length} Games · {sys.core}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Selected Console ROM Catalog */}
      {currentSystem ? (
        <section className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
            <div>
              <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                {searchAllSystems ? 'All Consoles Catalog' : currentSystem.fullName}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {searchAllSystems
                  ? `Showing matching ROMs across all ${systems.length} platforms`
                  : `${currentSystem.era} · Browser Core: ${currentSystem.core} · Supported: ${currentSystem.extensions.join(', ')}`}
              </p>
            </div>
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
              {catalogEntries.length} Titles Ready
            </span>
          </div>

          {!searchAllSystems && currentSystem.id === 'switch' ? (
            <div className="win98-surface rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300">
              Verified Nintendo Switch homebrew &amp; recompilation releases (<span className="font-mono">.nro</span> / ARM64
              Switch packages). Select any title to inspect its live <span className="font-mono">NRO0</span> /{' '}
              <span className="font-mono">NACP</span> metadata, extract its Switch Home Menu icon, and download the
              authentic Switch binary.
            </div>
          ) : !searchAllSystems && currentSystem.id === 'pokemon-hacks' ? (
            <div className="win98-surface space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900/70">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h4 className="flex items-center gap-2 font-display text-sm font-bold text-slate-900 dark:text-white">
                    <Wrench className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                    In-Browser IPS &amp; BPS Pokémon ROM Hack Patcher
                  </h4>
                  <p className="mt-1 max-w-3xl text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    The first 4 standalone fan games boot with 1 click. For official GitHub{' '}
                    <span className="font-mono">.bps / .ips</span> ROM hack patches (<em>Yellow Legacy, Crystal Legacy, Emerald Legacy, Polished Crystal, Star Beasts</em>), load your own base{' '}
                    <span className="font-mono">.gb / .gbc / .gba</span> cartridge once into its slot below — patching runs 100% locally in your browser.
                  </p>
                </div>
                {lastPatchedBlob ? (
                  <button
                    type="button"
                    onClick={() => {
                      const blob = new Blob([lastPatchedBlob.bytes], { type: 'application/octet-stream' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = lastPatchedBlob.filename;
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                    className="win98-button inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Save Patched ROM
                  </button>
                ) : null}
              </div>

              <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
                {BASE_ROM_SLOTS.map((slot) => {
                  const loaded = baseRoms[slot.key];
                  return (
                    <label
                      key={slot.key}
                      className={`win98-button flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition-colors ${
                        loaded
                          ? 'border-emerald-500/70 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300'
                          : 'border-slate-300 bg-white text-slate-700 hover:border-amber-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                      }`}
                    >
                      <span className="truncate font-medium">
                        {loaded ? `${slot.label.split(' (')[0]} Ready` : `Load ${slot.label}`}
                      </span>
                      {loaded ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Upload className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      )}
                      <input
                        type="file"
                        accept={slot.accept}
                        onChange={(e) => handleSlotBaseUpload(slot.key, e)}
                        className="hidden"
                      />
                    </label>
                  );
                })}
              </div>

              {/* Custom IPS / BPS Patch Uploader */}
              <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Custom Patch:
                </span>
                <label className="win98-button inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                  <Upload className="h-3.5 w-3.5" />
                  {customPatchFile ? customPatchFile.name : 'Choose .ips / .bps'}
                  <input
                    type="file"
                    accept=".ips,.bps"
                    onChange={(e) => setCustomPatchFile(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                </label>
                <select
                  value={customBaseSlot}
                  onChange={(e) => setCustomBaseSlot(e.target.value)}
                  className="win98-inset rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  {BASE_ROM_SLOTS.map((s) => (
                    <option key={s.key} value={s.key}>
                      Base: {s.label}
                    </option>
                  ))}
                </select>
                <select
                  value={customPatchCore}
                  onChange={(e) => setCustomPatchCore(e.target.value)}
                  className="win98-inset rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option value="gambatte">Core: Gambatte (GB/GBC)</option>
                  <option value="mgba">Core: mGBA (GBA)</option>
                </select>
                <button
                  type="button"
                  disabled={patchingGameId === 'custom-patch'}
                  onClick={handleRunCustomPatch}
                  className="win98-button inline-flex items-center gap-1.5 rounded-md bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5" />
                  {patchingGameId === 'custom-patch' ? 'Patching...' : 'Patch & Boot'}
                </button>
              </div>

              {patchError ? (
                <div className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
                  {patchError}
                </div>
              ) : null}
            </div>
          ) : (
            <div className="win98-surface rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-300">
              Preloaded titles are verified open-source, fan-made, and homebrew Nintendo tributes (Pokémon, Mario, Zelda, Smash, Picross &amp; more). Commercial retail ROMs cannot be redistributed due to copyright — load your own personal{' '}
              <span className="font-mono">.gb / .gbc / .gba / .z64 / .nds / .nes / .sfc</span> dumps anytime via{' '}
              <strong>Load Local ROM</strong> above.
            </div>
          )}

          {/* Hidden 1-click file picker when user clicks a patch hack without cached base ROM */}
          <input
            ref={quickBaseInputRef}
            type="file"
            accept=".gb,.gbc,.gba"
            onChange={handleQuickBaseSelected}
            className="hidden"
          />

          <div className={`grid gap-5 sm:grid-cols-2 lg:grid-cols-3 ${settings.compactGrid ? 'xl:grid-cols-4' : ''}`}>
            {catalogEntries.map(({ system, game }) => {
              const isSwitchEntry = system.core === 'switch-nro' || system.id === 'switch';
              const isPatchHack = Boolean(game.patchUrl);
              const hasCachedBase = isPatchHack && game.baseKey ? Boolean(baseRoms[game.baseKey]) : false;
              const isPatchingThis = patchingGameId === game.id;
              const isFav = favoriteIds.includes(game.id);
              return (
                <article
                  key={game.id}
                  className="win98-surface group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white transition-colors hover:border-amber-500/60 dark:border-slate-800 dark:bg-slate-900"
                >
                  <button
                    type="button"
                    onClick={() => launchSystemRom(system, game)}
                    className="relative w-full text-left focus:outline-none"
                  >
                    <ArtworkPoster
                      src={game.poster || game.cover}
                      title={game.title}
                      subtitle={`${system.name} · ${game.genre}`}
                      aspectClass="aspect-[4/3]"
                    />
                    <div className="pointer-events-none absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-slate-950/95 via-slate-950/80 to-slate-950/25 p-3.5 opacity-0 transition-all duration-200 group-hover:opacity-100 group-focus-within:opacity-100">
                      <div className="translate-y-1.5 transition-transform duration-200 group-hover:translate-y-0 group-focus-within:translate-y-0">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-400">
                          {system.name} · {game.genre}
                        </div>
                        <p className="mt-1 line-clamp-4 text-xs leading-relaxed text-slate-100">
                          {game.description || `Play ${game.title} on ${(game.bootCore || system.core).toUpperCase()}.`}
                        </p>
                        <div className="mt-1.5 truncate border-t border-white/15 pt-1.5 font-mono text-[10px] text-slate-300">
                          {isPatchHack && game.baseLabel
                            ? `Requires: ${game.baseLabel}`
                            : `Core: ${(game.bootCore || system.core).toUpperCase()} · ${system.fullName}`}
                        </div>
                      </div>
                    </div>
                  </button>
                  <div className="flex flex-1 flex-col justify-between p-4">
                    <div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {system.name} · {game.genre} · {game.year || 'Retro'}
                      </div>
                      <h4 className="mt-1 font-display text-base font-semibold text-slate-900 dark:text-white">
                        {game.title}
                      </h4>
                      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        {game.description}
                      </p>
                      {isPatchHack && game.baseLabel ? (
                        <div className="mt-2 font-mono text-[11px] text-amber-700 dark:text-amber-400">
                          Requires: {game.baseLabel}
                        </div>
                      ) : null}
                    </div>
                    <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isPatchingThis}
                        onClick={() => launchSystemRom(system, game)}
                        className="win98-button inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-amber-600 dark:bg-amber-600 dark:hover:bg-amber-500 disabled:opacity-60"
                      >
                        {isSwitchEntry ? (
                          <>
                            <PackageCheck className="h-3.5 w-3.5" />
                            Inspect &amp; Get Switch .NRO
                          </>
                        ) : isPatchHack ? (
                          <>
                            <Wrench className="h-3.5 w-3.5" />
                            {isPatchingThis
                              ? 'Patching...'
                              : hasCachedBase
                                ? 'Patch & Play Now'
                                : 'Pick Base ROM & Play'}
                          </>
                        ) : (
                          <>
                            <Play className="h-3.5 w-3.5" />
                            Boot on {(game.bootCore || system.name).toUpperCase()}
                          </>
                        )}
                      </button>
                      {onToggleFavorite ? (
                        <button
                          type="button"
                          onClick={() => onToggleFavorite(game.id)}
                          aria-label={isFav ? `Unfavorite ${game.title}` : `Favorite ${game.title}`}
                          className={`win98-button rounded-lg border p-2 transition-colors ${
                            isFav
                              ? 'border-rose-400 bg-rose-50 text-rose-600 dark:border-rose-700 dark:bg-rose-950/40 dark:text-rose-400'
                              : 'border-slate-200 text-slate-400 hover:text-rose-500 dark:border-slate-700 dark:text-slate-400'
                          }`}
                        >
                          <Heart className={`h-3.5 w-3.5 ${isFav ? 'fill-current' : ''}`} />
                        </button>
                      ) : null}
                      {isPatchHack ? (
                        <a
                          href={`/api/rom-patch?url=${encodeURIComponent(game.patchUrl)}${game.patchEntry ? `&entry=${encodeURIComponent(game.patchEntry)}` : ''}`}
                          download
                          title="Download raw IPS/BPS patch"
                          className="win98-button inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white p-2 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </a>
                      ) : null}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ) : null}
    </div>
  );
}
