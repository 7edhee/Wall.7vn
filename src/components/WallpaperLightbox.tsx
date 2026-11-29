import { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Monitor,
  Square,
  X,
} from 'lucide-react';
import { RESOLUTION_PRESETS } from '../data/wallpapers';
import { ExportFormat, Wallpaper } from '../types/wallpaper';
import { exportWallpaperImage, formatFileSize } from '../utils/wallpaperSource';
import { WallpaperArtwork } from './WallpaperArtwork';

interface WallpaperLightboxProps {
  wallpaper: Wallpaper | null;
  allWallpapers: Wallpaper[];
  isSaved: boolean;
  downloadCount: number;
  onClose: () => void;
  onNavigate: (wallpaper: Wallpaper) => void;
  onToggleSave: (id: string) => void;
  onSelectTag: (tag: string) => void;
  onSelectCategory: (category: string) => void;
  onDownloaded: (id: string) => void;
  onDimensionsDetected: (id: string, width: number, height: number) => void;
}

type PreviewMode = 'canvas' | 'desktop';

export function WallpaperLightbox({
  wallpaper,
  allWallpapers,
  isSaved,
  downloadCount,
  onClose,
  onNavigate,
  onToggleSave,
  onSelectTag,
  onSelectCategory,
  onDownloaded,
  onDimensionsDetected,
}: WallpaperLightboxProps) {
  const [previewMode, setPreviewMode] = useState<PreviewMode>('canvas');
  const [selectedPresetId, setSelectedPresetId] = useState<string>('4k');
  const [format, setFormat] = useState<ExportFormat>('original');
  const [exporting, setExporting] = useState(false);
  const [exported, setExported] = useState(false);

  useEffect(() => {
    if (!wallpaper) return;
    setSelectedPresetId(wallpaper.orientation === 'ultrawide' ? 'uwqhd' : '4k');
    setFormat('original');
    setPreviewMode('canvas');
    setExported(false);
  }, [wallpaper]);

  const currentIndex = useMemo(() => {
    if (!wallpaper) return -1;
    return allWallpapers.findIndex((item) => item.id === wallpaper.id);
  }, [wallpaper, allWallpapers]);

  const prevWallpaper =
    currentIndex > 0 ? allWallpapers[currentIndex - 1] : allWallpapers[allWallpapers.length - 1];
  const nextWallpaper =
    currentIndex >= 0 && currentIndex < allWallpapers.length - 1
      ? allWallpapers[currentIndex + 1]
      : allWallpapers[0];

  useEffect(() => {
    if (!wallpaper) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowLeft' && prevWallpaper && allWallpapers.length > 1) {
        onNavigate(prevWallpaper);
      } else if (e.key === 'ArrowRight' && nextWallpaper && allWallpapers.length > 1) {
        onNavigate(nextWallpaper);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [wallpaper, prevWallpaper, nextWallpaper, allWallpapers.length, onClose, onNavigate]);

  if (!wallpaper) return null;

  const activePreset =
    RESOLUTION_PRESETS.find((p) => p.id === selectedPresetId) ?? RESOLUTION_PRESETS[0];

  const handleDownload = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      await exportWallpaperImage(
        wallpaper,
        format === 'original' ? undefined : activePreset.width,
        format === 'original' ? undefined : activePreset.height,
        format
      );
      onDownloaded(wallpaper.id);
      setExported(true);
      setTimeout(() => setExported(false), 2400);
    } finally {
      setExporting(false);
    }
  };

  const sizeLabel = formatFileSize(wallpaper.sizeBytes);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${wallpaper.title} preview and download`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/88 backdrop-blur-sm p-4 md:p-8"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-6xl max-h-[92vh] overflow-y-auto lg:overflow-hidden rounded-2xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 shadow-2xl grid grid-cols-1 lg:grid-cols-12"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Left: Visual Preview Stage */}
        <div className="lg:col-span-8 bg-zinc-100 dark:bg-zinc-900/80 p-5 md:p-8 flex flex-col justify-between min-h-[360px] lg:min-h-[580px] border-b lg:border-b-0 lg:border-r border-zinc-200 dark:border-zinc-800">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setPreviewMode('canvas')}
                className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  previewMode === 'canvas'
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                <Square className="w-3.5 h-3.5" />
                <span>Raw Canvas</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode('desktop')}
                className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  previewMode === 'desktop'
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" />
                <span>Desktop Monitor</span>
              </button>
            </div>

            {allWallpapers.length > 1 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate(prevWallpaper)}
                  aria-label="Previous wallpaper"
                  className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400 px-1">
                  {currentIndex + 1} / {allWallpapers.length}
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate(nextWallpaper)}
                  aria-label="Next wallpaper"
                  className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          <div className="flex-1 flex items-center justify-center py-2">
            {previewMode === 'canvas' && (
              <div
                className={`relative overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-lg w-full ${
                  wallpaper.aspectRatio === '21:9' ? 'aspect-[21/9]' : 'aspect-video'
                }`}
              >
                <WallpaperArtwork
                  wallpaper={wallpaper}
                  onDimensionsDetected={onDimensionsDetected}
                />
              </div>
            )}

            {previewMode === 'desktop' && (
              <div className="w-full max-w-2xl">
                <div
                  className={`rounded-xl border-4 border-zinc-900 dark:border-zinc-700 bg-zinc-900 overflow-hidden shadow-xl relative ${
                    wallpaper.aspectRatio === '21:9' ? 'aspect-[21/9]' : 'aspect-video'
                  }`}
                >
                  <WallpaperArtwork
                    wallpaper={wallpaper}
                    onDimensionsDetected={onDimensionsDetected}
                  />
                  <div className="pointer-events-none absolute top-3 inset-x-4 flex items-center justify-between text-[11px] font-medium text-white/90 drop-shadow">
                    <span>Finder · File · Edit · View</span>
                    <span className="font-mono tabular-nums">Sat 22:45</span>
                  </div>
                  <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 px-4 py-1.5 rounded-xl bg-white/20 backdrop-blur-md border border-white/25 flex items-center gap-2.5">
                    <span className="w-5 h-5 rounded-md bg-white/80" />
                    <span className="w-5 h-5 rounded-md bg-blue-500/80" />
                    <span className="w-5 h-5 rounded-md bg-zinc-900/80" />
                    <span className="w-5 h-5 rounded-md bg-amber-400/80" />
                  </div>
                </div>
                <div className="mx-auto w-24 h-3 bg-zinc-300 dark:bg-zinc-700 rounded-b-md" />
                <div className="mx-auto w-40 h-1.5 bg-zinc-400 dark:bg-zinc-600 rounded-full" />
              </div>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <span className="font-mono truncate">{wallpaper.fileName}</span>
          </div>
        </div>

        {/* Right: Metadata, Tags & Multi-Resolution Export */}
        <div className="lg:col-span-4 p-6 md:p-7 flex flex-col justify-between gap-6">
          <div>
            <div className="flex items-start justify-between gap-4">
              <div>
                <button
                  type="button"
                  onClick={() => {
                    onSelectCategory(wallpaper.category);
                    onClose();
                  }}
                  className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  {wallpaper.category}
                </button>
                <h2 className="mt-1 font-serif text-2xl font-medium tracking-tight text-zinc-950 dark:text-zinc-50">
                  {wallpaper.title}
                </h2>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close preview"
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {wallpaper.description && (
              <p className="mt-4 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
                {wallpaper.description}
              </p>
            )}

            <dl className="mt-5 pt-5 border-t border-zinc-200 dark:border-zinc-800 grid grid-cols-2 gap-4 text-xs">
              <div>
                <dt className="text-zinc-500 dark:text-zinc-400">Dimensions</dt>
                <dd className="mt-1 font-mono tabular-nums font-medium text-zinc-900 dark:text-zinc-100">
                  {wallpaper.nativeResolution}
                </dd>
              </div>
              <div>
                <dt className="text-zinc-500 dark:text-zinc-400">Downloads</dt>
                <dd className="mt-1 font-mono tabular-nums font-medium text-zinc-900 dark:text-zinc-100">
                  {downloadCount.toLocaleString()}
                </dd>
              </div>
              {sizeLabel && (
                <div>
                  <dt className="text-zinc-500 dark:text-zinc-400">File Size</dt>
                  <dd className="mt-1 font-mono tabular-nums font-medium text-zinc-900 dark:text-zinc-100">
                    {sizeLabel}
                  </dd>
                </div>
              )}
              {wallpaper.artist && wallpaper.artist !== 'Wall.7vn' && (
                <div>
                  <dt className="text-zinc-500 dark:text-zinc-400">Artist</dt>
                  <dd className="mt-1 font-medium text-zinc-900 dark:text-zinc-100">
                    {wallpaper.artist}
                  </dd>
                </div>
              )}
            </dl>

            {/* Interactive Tags */}
            <div className="mt-5 pt-5 border-t border-zinc-200 dark:border-zinc-800">
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mb-2">Tags</p>
              <div className="flex flex-wrap gap-1.5">
                {wallpaper.tags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => {
                      onSelectTag(tag);
                      onClose();
                    }}
                    className="min-h-[34px] px-2.5 py-1 rounded-md border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-700 dark:text-zinc-300 hover:border-blue-600 hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {tag}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Export Format & Resolution Controls */}
          <div className="pt-5 border-t border-zinc-200 dark:border-zinc-800 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">Download Mode</span>
              <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => setFormat('original')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    format === 'original'
                      ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-sm'
                      : 'text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  Original
                </button>
                <button
                  type="button"
                  onClick={() => setFormat('png')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    format === 'png'
                      ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-sm'
                      : 'text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  PNG
                </button>
                <button
                  type="button"
                  onClick={() => setFormat('jpeg')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    format === 'jpeg'
                      ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-sm'
                      : 'text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  JPEG
                </button>
              </div>
            </div>

            {format !== 'original' && (
              <div>
                <label
                  htmlFor="resolution-select"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                >
                  Target PC Resolution
                </label>
                <select
                  id="resolution-select"
                  value={selectedPresetId}
                  onChange={(e) => setSelectedPresetId(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100 font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  {RESOLUTION_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.label} — {preset.width} × {preset.height}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleDownload}
                disabled={exporting}
                className="flex-1 min-h-[44px] px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 disabled:opacity-70"
              >
                {exported ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>
                      {format === 'original'
                        ? 'Original Downloaded'
                        : `Downloaded ${activePreset.width}×${activePreset.height}`}
                    </span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    <span>
                      {exporting
                        ? 'Preparing File…'
                        : format === 'original'
                          ? 'Download Original'
                          : 'Download Scaled'}
                    </span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => onToggleSave(wallpaper.id)}
                aria-label={isSaved ? 'Remove from saved' : 'Save wallpaper'}
                aria-pressed={isSaved}
                className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  isSaved
                    ? 'border-blue-600 bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400'
                    : 'border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900'
                }`}
              >
                <Bookmark className="w-4 h-4" fill={isSaved ? 'currentColor' : 'none'} />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
