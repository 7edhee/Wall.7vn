import { useState } from 'react';
import { Bookmark, Check, Download, Maximize2 } from 'lucide-react';
import { Wallpaper } from '../types/wallpaper';
import { exportWallpaperImage, formatFileSize } from '../utils/wallpaperSource';
import { WallpaperArtwork } from './WallpaperArtwork';

interface WallpaperCardProps {
  wallpaper: Wallpaper;
  isSaved: boolean;
  downloadCount: number;
  activeTag: string | null;
  onToggleSave: (id: string) => void;
  onSelectWallpaper: (wallpaper: Wallpaper) => void;
  onSelectTag: (tag: string) => void;
  onDownloaded: (id: string) => void;
  onDimensionsDetected: (id: string, width: number, height: number) => void;
}

export function WallpaperCard({
  wallpaper,
  isSaved,
  downloadCount,
  activeTag,
  onToggleSave,
  onSelectWallpaper,
  onSelectTag,
  onDownloaded,
  onDimensionsDetected,
}: WallpaperCardProps) {
  const [downloading, setDownloading] = useState(false);
  const [justDownloaded, setJustDownloaded] = useState(false);

  const aspectClass =
    wallpaper.aspectRatio === '21:9' ? 'aspect-[21/9]' : 'aspect-video';

  const handleQuickDownload = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (downloading) return;
    setDownloading(true);
    try {
      await exportWallpaperImage(wallpaper, undefined, undefined, 'original');
      onDownloaded(wallpaper.id);
      setJustDownloaded(true);
      setTimeout(() => setJustDownloaded(false), 1800);
    } finally {
      setDownloading(false);
    }
  };

  const sizeLabel = formatFileSize(wallpaper.sizeBytes);

  return (
    <article className="group">
      <div
        className={`relative w-full ${aspectClass} rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900`}
      >
        <button
          type="button"
          onClick={() => onSelectWallpaper(wallpaper)}
          className="block w-full h-full text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-zinc-950"
          aria-label={`Inspect and download ${wallpaper.title}`}
        >
          <WallpaperArtwork
            wallpaper={wallpaper}
            useThumbnail={true}
            onDimensionsDetected={onDimensionsDetected}
            className="transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.02]"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-200" />
        </button>

        {/* Top-right Save & Inspect quick controls */}
        <div className="absolute top-3 right-3 flex items-center gap-2 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-200">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleSave(wallpaper.id);
            }}
            aria-label={isSaved ? `Remove ${wallpaper.title} from saved` : `Save ${wallpaper.title}`}
            aria-pressed={isSaved}
            className={`min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              isSaved
                ? 'bg-blue-600 border-blue-500 text-white'
                : 'bg-zinc-950/75 border-white/15 text-white hover:bg-zinc-900'
            }`}
          >
            <Bookmark className="w-4 h-4" fill={isSaved ? 'currentColor' : 'none'} />
          </button>

          <button
            type="button"
            onClick={() => onSelectWallpaper(wallpaper)}
            aria-label={`Open full preview for ${wallpaper.title}`}
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg bg-zinc-950/75 border border-white/15 text-white hover:bg-zinc-900 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        </div>

        {/* Bottom hover scrim action bar */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 p-4 flex items-end justify-between gap-3 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-200">
          <div className="min-w-0 text-white">
            <p className="text-xs text-white/85 font-mono tabular-nums truncate">
              {wallpaper.nativeResolution}
            </p>
            {sizeLabel && (
              <p className="text-xs text-white/75 font-mono tabular-nums truncate">{sizeLabel}</p>
            )}
          </div>
          <button
            type="button"
            onClick={handleQuickDownload}
            disabled={downloading}
            className="pointer-events-auto min-h-[40px] px-3.5 py-2 rounded-lg bg-white text-zinc-950 hover:bg-zinc-100 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-70"
          >
            {justDownloaded ? (
              <>
                <Check className="w-3.5 h-3.5 text-blue-600" />
                <span>Downloaded</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>{downloading ? 'Saving' : 'Download'}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Clean unboxed card typography & zero-pill metadata */}
      <div className="mt-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <button
            type="button"
            onClick={() => onSelectWallpaper(wallpaper)}
            className="text-left text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 hover:text-blue-600 dark:hover:text-blue-400 transition-colors truncate block max-w-full cursor-pointer focus-visible:outline-none focus-visible:underline"
          >
            {wallpaper.title}
          </button>

          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
            <span>{wallpaper.category}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{wallpaper.nativeResolution}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {downloadCount.toLocaleString()} {downloadCount === 1 ? 'download' : 'downloads'}
            </span>
          </div>

          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            {wallpaper.tags.slice(0, 4).map((tag, index) => {
              const isSelected = activeTag === tag;
              return (
                <span key={tag} className="inline-flex items-center gap-2">
                  {index > 0 && (
                    <span className="text-zinc-300 dark:text-zinc-700" aria-hidden="true">
                      /
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => onSelectTag(tag)}
                    className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:underline ${
                      isSelected
                        ? 'text-blue-600 dark:text-blue-400 font-semibold underline underline-offset-4'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                    }`}
                  >
                    {tag}
                  </button>
                </span>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onToggleSave(wallpaper.id)}
          aria-label={isSaved ? `Remove ${wallpaper.title} from saved` : `Save ${wallpaper.title}`}
          aria-pressed={isSaved}
          className={`min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
            isSaved
              ? 'border-blue-600/30 bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:border-blue-500/40 dark:text-blue-400'
              : 'border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:border-zinc-300 dark:hover:border-zinc-700'
          }`}
        >
          <Bookmark className="w-4 h-4" fill={isSaved ? 'currentColor' : 'none'} />
        </button>
      </div>
    </article>
  );
}
