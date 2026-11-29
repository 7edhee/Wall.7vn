import { ExportFormat, Wallpaper } from '../types/wallpaper';

export function getAllUniqueTags(items: Wallpaper[]): string[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    for (const tag of item.tags) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([tag]) => tag);
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load image for export'));
    img.src = src;
  });
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Downloads either the original uploaded file directly or renders a
 * resolution-scaled PNG/JPEG export for the user's PC monitor.
 */
export async function exportWallpaperImage(
  wallpaper: Wallpaper,
  targetWidth?: number,
  targetHeight?: number,
  format: ExportFormat = 'original'
): Promise<void> {
  if (format === 'original' || !targetWidth || !targetHeight) {
    const response = await fetch(wallpaper.downloadUrl);
    if (!response.ok) {
      throw new Error('Failed to download wallpaper file.');
    }
    const blob = await response.blob();
    triggerBlobDownload(blob, wallpaper.fileName);
    return;
  }

  const img = await loadImage(wallpaper.imageUrl);
  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D export canvas');
  }

  const srcRatio = img.naturalWidth / img.naturalHeight;
  const dstRatio = targetWidth / targetHeight;

  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;

  if (srcRatio > dstRatio) {
    sw = img.naturalHeight * dstRatio;
    sx = (img.naturalWidth - sw) / 2;
  } else if (srcRatio < dstRatio) {
    sh = img.naturalWidth / dstRatio;
    sy = (img.naturalHeight - sh) / 2;
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetWidth, targetHeight);

  const mimeType = format === 'png' ? 'image/png' : 'image/jpeg';
  const quality = format === 'png' ? undefined : 0.95;

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, mimeType, quality)
  );

  if (!blob) {
    throw new Error('Failed to encode exported wallpaper');
  }

  triggerBlobDownload(
    blob,
    `wall7vn-${wallpaper.slug}-${targetWidth}x${targetHeight}.${format}`
  );
}
