import { useState } from 'react';
import { Wallpaper } from '../types/wallpaper';

interface WallpaperArtworkProps {
  wallpaper: Wallpaper;
  className?: string;
  useThumbnail?: boolean;
  onDimensionsDetected?: (id: string, width: number, height: number) => void;
}

export function WallpaperArtwork({
  wallpaper,
  className = '',
  useThumbnail = false,
  onDimensionsDetected,
}: WallpaperArtworkProps) {
  const [imgError, setImgError] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [useFallback, setUseFallback] = useState(false);

  const displaySrc =
    useThumbnail && wallpaper.thumbnailUrl && !useFallback
      ? wallpaper.thumbnailUrl
      : wallpaper.imageUrl;

  if (imgError || !displaySrc) {
    return (
      <div className="w-full h-full bg-zinc-900 text-zinc-200 flex flex-col items-center justify-center p-6 text-center">
        <span className="font-serif text-lg font-medium tracking-tight">{wallpaper.title}</span>
        <span className="mt-1 text-xs text-zinc-400">{wallpaper.fileName}</span>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full overflow-hidden bg-zinc-200 dark:bg-zinc-900">
      <img
        src={displaySrc}
        alt={`${wallpaper.title} — ${wallpaper.category} PC wallpaper`}
        referrerPolicy="no-referrer"
        loading="lazy"
        onLoad={(e) => {
          setImgLoaded(true);
          const img = e.currentTarget;
          if (!useThumbnail && onDimensionsDetected && img.naturalWidth > 0 && img.naturalHeight > 0) {
            onDimensionsDetected(wallpaper.id, img.naturalWidth, img.naturalHeight);
          }
        }}
        onError={() => {
          if (useThumbnail && wallpaper.thumbnailUrl && !useFallback) {
            setUseFallback(true);
          } else {
            setImgError(true);
          }
        }}
        className={`w-full h-full object-cover transition-opacity duration-300 ${
          imgLoaded ? 'opacity-100' : 'opacity-0'
        } ${className}`}
      />
    </div>
  );
}
