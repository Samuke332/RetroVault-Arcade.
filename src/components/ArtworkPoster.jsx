import { useState } from 'react';
import { Gamepad2 } from 'lucide-react';

const PALETTES = [
  { bg: 'from-slate-900 via-zinc-900 to-amber-950', accent: 'text-amber-400', border: 'border-amber-500/20' },
  { bg: 'from-zinc-900 via-slate-900 to-rose-950', accent: 'text-rose-400', border: 'border-rose-500/20' },
  { bg: 'from-slate-900 via-slate-800 to-sky-950', accent: 'text-sky-400', border: 'border-sky-500/20' },
  { bg: 'from-zinc-900 via-neutral-900 to-emerald-950', accent: 'text-emerald-400', border: 'border-emerald-500/20' },
  { bg: 'from-slate-950 via-indigo-950 to-slate-900', accent: 'text-indigo-400', border: 'border-indigo-500/20' },
];

function hashString(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

export default function ArtworkPoster({ src, title, subtitle, aspectClass = 'aspect-[4/3]', className = '' }) {
  const [failed, setFailed] = useState(false);
  const palette = PALETTES[hashString(title || 'retro') % PALETTES.length];
  const resolvedSrc = src && src.startsWith('https://raw.githubusercontent.com/')
    ? `/api/rom-proxy?url=${encodeURIComponent(src)}`
    : src;

  const showFallback = !resolvedSrc || failed;

  return (
    <div
      className={`relative overflow-hidden bg-slate-900 ${aspectClass} ${className}`}
    >
      {!showFallback ? (
        <img
          src={resolvedSrc}
          alt={title}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
      ) : (
        <div
          className={`flex h-full w-full flex-col justify-between bg-gradient-to-br ${palette.bg} p-4 text-white`}
        >
          <div className="flex items-center justify-between">
            <Gamepad2 className={`h-5 w-5 ${palette.accent}`} />
            <span className="font-mono text-[11px] text-white/60">HTML5</span>
          </div>
          <div>
            <div className="line-clamp-2 font-display text-base font-semibold leading-tight text-white">
              {title}
            </div>
            {subtitle ? (
              <div className="mt-1 truncate text-xs text-white/65">{subtitle}</div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
