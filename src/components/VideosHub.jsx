import { useMemo, useState } from 'react';
import {
  Play,
  Plus,
  Trash2,
  ListMusic,
  ArrowUp,
  ArrowDown,
  SkipBack,
  SkipForward,
  Shuffle,
  Search,
  FolderPlus,
  X,
} from 'lucide-react';
import { extractYoutubeId, playUiSound } from '../utils/storage.js';

export default function VideosHub({
  videos,
  playlists,
  onAddVideo,
  onDeleteVideo,
  onCreatePlaylist,
  onDeletePlaylist,
  onToggleVideoInPlaylist,
  onMoveVideoInPlaylist,
  settings,
}) {
  const [selectedPlaylistId, setSelectedPlaylistId] = useState('ALL');
  const [search, setSearch] = useState('');
  const [activeVideoId, setActiveVideoId] = useState(videos[0]?.id || '');
  const [shuffleMode, setShuffleMode] = useState(false);

  // Add Video form
  const [ytInput, setYtInput] = useState('');
  const [ytTitle, setYtTitle] = useState('');
  const [ytCategory, setYtCategory] = useState('Gaming');
  const [ytPlaylistTarget, setYtPlaylistTarget] = useState(playlists[0]?.id || '');
  const [videoError, setVideoError] = useState('');

  // New Playlist form
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [showNewPlaylist, setShowNewPlaylist] = useState(false);

  const selectedPlaylist = useMemo(
    () => playlists.find((p) => p.id === selectedPlaylistId) || null,
    [playlists, selectedPlaylistId]
  );

  const queueVideos = useMemo(() => {
    const q = search.trim().toLowerCase();
    let baseList = videos;
    if (selectedPlaylist) {
      baseList = selectedPlaylist.videoIds
        .map((id) => videos.find((v) => v.id === id))
        .filter(Boolean);
    }
    if (!q) return baseList;
    return baseList.filter(
      (v) =>
        v.title.toLowerCase().includes(q) ||
        v.category.toLowerCase().includes(q) ||
        (v.channel || '').toLowerCase().includes(q)
    );
  }, [videos, selectedPlaylist, search]);

  const activeVideo = useMemo(
    () => videos.find((v) => v.id === activeVideoId) || queueVideos[0] || videos[0] || null,
    [videos, queueVideos, activeVideoId]
  );

  async function handleAddVideoSubmit(e) {
    e.preventDefault();
    setVideoError('');
    const youtubeId = extractYoutubeId(ytInput);
    if (!youtubeId) {
      setVideoError('Enter a valid YouTube video URL or 11-character video ID.');
      return;
    }

    let resolvedTitle = ytTitle.trim();
    let resolvedAuthor = 'YouTube Link';
    if (!resolvedTitle) {
      try {
        const res = await fetch(
          `https://noembed.com/embed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${youtubeId}`)}`
        );
        if (res.ok) {
          const data = await res.json();
          if (data?.title) resolvedTitle = data.title;
          if (data?.author_name) resolvedAuthor = data.author_name;
        }
      } catch {
        // Fallback title used below
      }
    }

    const newVid = {
      id: `vid-${Date.now()}`,
      youtubeId,
      title: resolvedTitle || `YouTube Video (${youtubeId})`,
      channel: resolvedAuthor,
      category: ytCategory,
      addedAt: new Date().toISOString().slice(0, 10),
    };

    onAddVideo(newVid, ytPlaylistTarget || null);
    setActiveVideoId(newVid.id);
    setYtInput('');
    setYtTitle('');
    playUiSound(settings.soundFx, 'launch');
  }

  function handleCreatePlaylistSubmit(e) {
    e.preventDefault();
    const name = newPlaylistName.trim();
    if (!name) return;
    const id = onCreatePlaylist(name);
    setSelectedPlaylistId(id);
    setYtPlaylistTarget(id);
    setNewPlaylistName('');
    setShowNewPlaylist(false);
    playUiSound(settings.soundFx);
  }

  function stepVideo(direction) {
    if (queueVideos.length === 0) return;
    if (shuffleMode && queueVideos.length > 1) {
      const others = queueVideos.filter((v) => v.id !== activeVideo?.id);
      const pick = others[Math.floor(Math.random() * others.length)];
      if (pick) setActiveVideoId(pick.id);
      return;
    }
    const idx = queueVideos.findIndex((v) => v.id === activeVideo?.id);
    const nextIdx =
      idx === -1
        ? 0
        : (idx + direction + queueVideos.length) % queueVideos.length;
    setActiveVideoId(queueVideos[nextIdx].id);
  }

  return (
    <div className="space-y-8">
      <section className="grid gap-6 lg:grid-cols-12">
        {/* Video Player + Add Form */}
        <div className="space-y-5 lg:col-span-8">
          <div className="win98-surface overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="aspect-video w-full bg-black">
              {activeVideo ? (
                <iframe
                  key={activeVideo.youtubeId}
                  title={activeVideo.title}
                  src={`https://www.youtube.com/embed/${activeVideo.youtubeId}?rel=0`}
                  referrerPolicy="strict-origin-when-cross-origin"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="h-full w-full border-0"
                />
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-slate-400">
                  Add a YouTube link below to start watching.
                </div>
              )}
            </div>

            {activeVideo ? (
              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 p-4 dark:border-slate-800">
                <div className="min-w-0">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {activeVideo.category} · {activeVideo.channel} · {activeVideo.addedAt}
                  </div>
                  <h2 className="mt-0.5 truncate font-display text-lg font-semibold text-slate-900 dark:text-white">
                    {activeVideo.title}
                  </h2>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => stepVideo(-1)}
                    className="win98-button rounded-lg border border-slate-300 bg-white p-2 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    title="Previous video"
                  >
                    <SkipBack className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShuffleMode((s) => !s)}
                    className={`win98-button rounded-lg border p-2 ${
                      shuffleMode
                        ? 'border-amber-500 bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                        : 'border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                    title="Shuffle queue"
                  >
                    <Shuffle className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => stepVideo(1)}
                    className="win98-button rounded-lg border border-slate-300 bg-white p-2 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    title="Next video"
                  >
                    <SkipForward className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ) : null}
          </div>

          {/* Add YouTube Video Form */}
          <form
            onSubmit={handleAddVideoSubmit}
            className="win98-surface rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Add Video from YouTube Link
            </h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-12">
              <div className="sm:col-span-5">
                <input
                  type="text"
                  value={ytInput}
                  onChange={(e) => setYtInput(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
              <div className="sm:col-span-3">
                <input
                  type="text"
                  value={ytTitle}
                  onChange={(e) => setYtTitle(e.target.value)}
                  placeholder="Title (auto if blank)"
                  className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
              <div className="sm:col-span-2">
                <select
                  value={ytPlaylistTarget}
                  onChange={(e) => setYtPlaylistTarget(e.target.value)}
                  aria-label="Target playlist"
                  className="win98-inset w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                >
                  <option value="">Library Only</option>
                  {playlists.map((pl) => (
                    <option key={pl.id} value={pl.id}>
                      {pl.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  className="win98-button inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-700"
                >
                  <Plus className="h-4 w-4" />
                  Add
                </button>
              </div>
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>Category:</span>
                {['Gaming', 'Rhythm', 'Horror', 'Retro OST', 'Walkthrough'].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setYtCategory(c)}
                    className={`rounded px-2 py-0.5 text-xs ${
                      ytCategory === c
                        ? 'bg-slate-900 text-white dark:bg-amber-600'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
              {videoError ? <span className="text-xs text-rose-600">{videoError}</span> : null}
            </div>
          </form>
        </div>

        {/* Playlist Management Sidebar */}
        <aside className="space-y-4 lg:col-span-4">
          <div className="win98-surface rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-white">
                <ListMusic className="h-4 w-4 text-amber-600" />
                Playlists
              </div>
              <button
                type="button"
                onClick={() => setShowNewPlaylist((s) => !s)}
                className="win98-button inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                New
              </button>
            </div>

            {showNewPlaylist ? (
              <form onSubmit={handleCreatePlaylistSubmit} className="mt-3 flex gap-2">
                <input
                  type="text"
                  value={newPlaylistName}
                  onChange={(e) => setNewPlaylistName(e.target.value)}
                  placeholder="Playlist name..."
                  className="win98-inset flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
                <button
                  type="submit"
                  className="win98-button rounded-md bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Create
                </button>
              </form>
            ) : null}

            <div className="mt-3 space-y-1">
              <button
                type="button"
                onClick={() => setSelectedPlaylistId('ALL')}
                className={`win98-button flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-medium ${
                  selectedPlaylistId === 'ALL'
                    ? 'win98-button-active bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-300'
                    : 'text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <span>All Saved Videos</span>
                <span className="font-mono text-[11px]">{videos.length}</span>
              </button>

              {playlists.map((pl) => (
                <div key={pl.id} className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setSelectedPlaylistId(pl.id)}
                    className={`win98-button flex flex-1 items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-medium ${
                      selectedPlaylistId === pl.id
                        ? 'win98-button-active bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-300'
                        : 'text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="truncate">{pl.name}</span>
                    <span className="font-mono text-[11px]">{pl.videoIds.length}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (selectedPlaylistId === pl.id) setSelectedPlaylistId('ALL');
                      onDeletePlaylist(pl.id);
                    }}
                    aria-label={`Delete ${pl.name}`}
                    className="rounded p-1.5 text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Queue & Video List */}
          <div className="win98-surface rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="relative mb-3">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter queue..."
                className="win98-inset w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
              {queueVideos.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">No videos in this view yet.</p>
              ) : (
                queueVideos.map((vid, idx) => {
                  const isPlaying = activeVideo?.id === vid.id;
                  return (
                    <div
                      key={vid.id}
                      className={`rounded-lg border p-2.5 transition-colors ${
                        isPlaying
                          ? 'border-amber-500 bg-amber-50/70 dark:bg-amber-950/30'
                          : 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            playUiSound(settings.soundFx);
                            setActiveVideoId(vid.id);
                          }}
                          className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
                        >
                          <img
                            src={`https://i.ytimg.com/vi/${vid.youtubeId}/hqdefault.jpg`}
                            alt={vid.title}
                            referrerPolicy="no-referrer"
                            className="h-12 w-20 shrink-0 rounded bg-slate-800 object-cover"
                          />
                          <div className="min-w-0">
                            <div className="line-clamp-2 text-xs font-semibold text-slate-900 dark:text-white">
                              {vid.title}
                            </div>
                            <div className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                              {vid.category} · {vid.channel}
                            </div>
                          </div>
                        </button>

                        <div className="flex shrink-0 flex-col items-end gap-1">
                          {selectedPlaylist ? (
                            <div className="flex items-center gap-0.5">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => onMoveVideoInPlaylist(selectedPlaylist.id, vid.id, -1)}
                                className="rounded p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 dark:hover:text-white"
                              >
                                <ArrowUp className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === queueVideos.length - 1}
                                onClick={() => onMoveVideoInPlaylist(selectedPlaylist.id, vid.id, 1)}
                                className="rounded p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 dark:hover:text-white"
                              >
                                <ArrowDown className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                title="Remove from playlist"
                                onClick={() => onToggleVideoInPlaylist(selectedPlaylist.id, vid.id)}
                                className="rounded p-1 text-slate-400 hover:text-rose-600"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setActiveVideoId(vid.id)}
                                className="rounded p-1 text-amber-600 hover:bg-amber-50 dark:text-amber-400"
                                title="Play"
                              >
                                <Play className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteVideo(vid.id)}
                                className="rounded p-1 text-slate-400 hover:text-rose-600"
                                title="Delete video"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Quick Assign to Playlists */}
                      {!selectedPlaylist && playlists.length > 0 ? (
                        <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-slate-200/70 pt-1.5 dark:border-slate-800">
                          <span className="text-[10px] text-slate-400">Playlists:</span>
                          {playlists.map((pl) => {
                            const inPl = pl.videoIds.includes(vid.id);
                            return (
                              <button
                                key={pl.id}
                                type="button"
                                onClick={() => onToggleVideoInPlaylist(pl.id, vid.id)}
                                className={`rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                                  inPl
                                    ? 'bg-amber-600 text-white'
                                    : 'bg-slate-200/70 text-slate-600 hover:bg-slate-300 dark:bg-slate-800 dark:text-slate-300'
                                }`}
                              >
                                {inPl ? `✓ ${pl.name}` : `+ ${pl.name}`}
                              </button>
                            );
                          })}
                        </div>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </aside>
      </section>
    </div>
  );
}
