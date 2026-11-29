import {
  ExportFormat,
  GitHubSourceConfig,
  Wallpaper,
  WallpaperManifestEntry,
} from '../types/wallpaper';

const IMAGE_EXT_REGEX = /\.(jpe?g|png|webp|avif)$/i;

interface GitHubContentItem {
  name: string;
  path: string;
  sha: string;
  size: number;
  type: 'file' | 'dir';
  download_url: string | null;
  html_url: string;
}

/**
 * Parses either a full GitHub folder URL:
 *   https://github.com/user/repo/tree/main/wallpapers/pc
 *   https://github.com/user/repo
 * or shorthand `user/repo`.
 */
export function parseGitHubInput(
  rawInput: string,
  fallbackBranch = 'main',
  fallbackPath = ''
): GitHubSourceConfig | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  try {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      const url = new URL(trimmed);
      if (!url.hostname.includes('github.com')) return null;
      const parts = url.pathname.split('/').filter(Boolean);
      if (parts.length < 2) return null;
      const owner = parts[0];
      const repo = parts[1].replace(/\.git$/, '');
      if (parts[2] === 'tree' && parts.length >= 4) {
        const branch = parts[3];
        const path = parts.slice(4).join('/');
        return { owner, repo, branch, path };
      }
      return {
        owner,
        repo,
        branch: fallbackBranch.trim() || 'main',
        path: fallbackPath.trim().replace(/^\/+|\/+$/g, ''),
      };
    }

    const parts = trimmed.split('/').filter(Boolean);
    if (parts.length >= 2) {
      return {
        owner: parts[0],
        repo: parts[1].replace(/\.git$/, ''),
        branch: fallbackBranch.trim() || 'main',
        path:
          parts.length > 2
            ? parts.slice(2).join('/')
            : fallbackPath.trim().replace(/^\/+|\/+$/g, ''),
      };
    }
  } catch {
    return null;
  }

  return null;
}

function toTitleCase(input: string): string {
  return input
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Extracts title and tags from a filename:
 * Examples:
 *   dolomites-blue-hour__alpine-mist-4k.jpg -> Title: "Dolomites Blue Hour", tags: ["alpine", "mist", "4k"]
 *   neon-tokyo [cyber, night, dark].png    -> Title: "Neon Tokyo", tags: ["cyber", "night", "dark"]
 *   minimal-horizon.webp                   -> Title: "Minimal Horizon", tags: ["desktop"]
 */
export function parseFileMetadata(
  fileName: string,
  folderCategory?: string,
  manifestEntry?: WallpaperManifestEntry
): {
  title: string;
  category: string;
  tags: string[];
  artist: string;
  description?: string;
} {
  const baseName = fileName.replace(IMAGE_EXT_REGEX, '');
  let titlePart = baseName;
  let parsedTags: string[] = [];

  // Pattern 1: name__tag1-tag2-tag3
  if (baseName.includes('__')) {
    const [rawTitle, rawTags] = baseName.split('__');
    titlePart = rawTitle;
    parsedTags = rawTags
      .split(/[-_,+\s]+/)
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
  } else {
    // Pattern 2: name [tag1, tag2]
    const bracketMatch = baseName.match(/^(.*?)\s*\[([^\]]+)\]\s*$/);
    if (bracketMatch) {
      titlePart = bracketMatch[1];
      parsedTags = bracketMatch[2]
        .split(/[,+\s]+/)
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);
    }
  }

  const category =
    manifestEntry?.category?.trim() ||
    (folderCategory ? toTitleCase(folderCategory) : 'Uncategorized');

  const finalTags =
    manifestEntry?.tags && manifestEntry.tags.length > 0
      ? manifestEntry.tags.map((t) => t.trim().toLowerCase()).filter(Boolean)
      : parsedTags.length > 0
        ? Array.from(new Set(parsedTags))
        : [slugify(category) || 'desktop'];

  return {
    title: manifestEntry?.title?.trim() || toTitleCase(titlePart) || fileName,
    category,
    tags: finalTags,
    artist: manifestEntry?.artist?.trim() || 'Uploaded Collection',
    description: manifestEntry?.description?.trim(),
  };
}

/**
 * Loads any wallpapers committed directly inside /src/wallpapers/**
 */
export function loadRepoFolderWallpapers(): Wallpaper[] {
  const modules = import.meta.glob<string>(
    '/src/wallpapers/**/*.{jpg,jpeg,png,webp,avif,JPG,JPEG,PNG,WEBP,AVIF}',
    { eager: true, import: 'default' }
  );

  const manifestModules = import.meta.glob<Record<string, WallpaperManifestEntry>>(
    '/src/wallpapers/**/manifest.json',
    { eager: true, import: 'default' }
  );

  const manifestMap: Record<string, WallpaperManifestEntry> = {};
  for (const [, entries] of Object.entries(manifestModules)) {
    if (entries && typeof entries === 'object') {
      Object.assign(manifestMap, entries);
    }
  }

  return Object.entries(modules).map(([fullPath, url]) => {
    const rel = fullPath.replace(/^\/src\/wallpapers\//, '');
    const segments = rel.split('/');
    const fileName = segments[segments.length - 1];
    const folderCategory = segments.length > 1 ? segments[0] : undefined;
    const manifestEntry = manifestMap[rel] ?? manifestMap[fileName];
    const meta = parseFileMetadata(fileName, folderCategory, manifestEntry);

    return {
      id: `repo:${rel}`,
      slug: slugify(meta.title) || slugify(fileName),
      title: meta.title,
      artist: meta.artist,
      category: meta.category,
      orientation: 'widescreen',
      aspectRatio: '16:9',
      nativeResolution: 'Original Upload',
      tags: meta.tags,
      imageUrl: url,
      downloadUrl: url,
      fileName,
      sourceType: 'repo-folder',
      description: meta.description,
    };
  });
}

async function fetchGitHubDirectory(
  owner: string,
  repo: string,
  path: string,
  branch: string
): Promise<GitHubContentItem[]> {
  const encodedPath = path
    .split('/')
    .filter(Boolean)
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  const endpoint = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
    repo
  )}/contents/${encodedPath}${branch ? `?ref=${encodeURIComponent(branch)}` : ''}`;

  const response = await fetch(endpoint, {
    headers: {
      Accept: 'application/vnd.github+json',
    },
  });

  if (!response.ok) {
    if (response.status === 404) {
      throw new Error('GitHub repository, branch, or folder path was not found.');
    }
    if (response.status === 403) {
      throw new Error('GitHub API rate limit reached. Try again in a few minutes.');
    }
    throw new Error(`GitHub request failed (${response.status}).`);
  }

  const data = await response.json();
  if (!Array.isArray(data)) {
    throw new Error('The specified GitHub path points to a file rather than a folder.');
  }
  return data as GitHubContentItem[];
}

async function tryFetchManifest(url: string): Promise<Record<string, WallpaperManifestEntry>> {
  try {
    const res = await fetch(url);
    if (!res.ok) return {};
    const parsed = await res.json();
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, WallpaperManifestEntry>) : {};
  } catch {
    return {};
  }
}

/**
 * Fetches wallpapers live from a public GitHub repository folder.
 * Subfolders inside the target folder automatically become Categories.
 */
export async function fetchGitHubWallpapers(
  config: GitHubSourceConfig
): Promise<Wallpaper[]> {
  const cleanRoot = config.path.trim().replace(/^\/+|\/+$/g, '');
  const rootItems = await fetchGitHubDirectory(
    config.owner,
    config.repo,
    cleanRoot,
    config.branch
  );

  // Check for optional manifest.json in the root folder
  const rootManifestFile = rootItems.find(
    (item) => item.type === 'file' && item.name.toLowerCase() === 'manifest.json'
  );
  const manifestMap = rootManifestFile?.download_url
    ? await tryFetchManifest(rootManifestFile.download_url)
    : {};

  const collected: { item: GitHubContentItem; categoryFolder?: string; relPath: string }[] = [];

  for (const item of rootItems) {
    if (item.type === 'file' && IMAGE_EXT_REGEX.test(item.name) && item.download_url) {
      collected.push({ item, relPath: item.name });
    }
  }

  // Inspect immediate subdirectories as Categories (up to 12 folders to stay well inside API limits)
  const subDirs = rootItems.filter((item) => item.type === 'dir').slice(0, 12);
  const subDirResults = await Promise.all(
    subDirs.map(async (dir) => {
      try {
        const items = await fetchGitHubDirectory(
          config.owner,
          config.repo,
          dir.path,
          config.branch
        );
        return { dirName: dir.name, items };
      } catch {
        return { dirName: dir.name, items: [] as GitHubContentItem[] };
      }
    })
  );

  for (const { dirName, items } of subDirResults) {
    const subManifest = items.find(
      (item) => item.type === 'file' && item.name.toLowerCase() === 'manifest.json'
    );
    if (subManifest?.download_url) {
      const subEntries = await tryFetchManifest(subManifest.download_url);
      for (const [k, v] of Object.entries(subEntries)) {
        manifestMap[`${dirName}/${k}`] = v;
      }
    }

    for (const item of items) {
      if (item.type === 'file' && IMAGE_EXT_REGEX.test(item.name) && item.download_url) {
        collected.push({
          item,
          categoryFolder: dirName,
          relPath: `${dirName}/${item.name}`,
        });
      }
    }
  }

  return collected.map(({ item, categoryFolder, relPath }) => {
    const manifestEntry = manifestMap[relPath] ?? manifestMap[item.name];
    const meta = parseFileMetadata(item.name, categoryFolder, manifestEntry);

    return {
      id: `gh:${item.sha}:${item.path}`,
      slug: slugify(meta.title) || slugify(item.name),
      title: meta.title,
      artist:
        manifestEntry?.artist?.trim() || `${config.owner}/${config.repo}`,
      category: meta.category,
      orientation: 'widescreen',
      aspectRatio: '16:9',
      nativeResolution: 'Original Upload',
      sizeBytes: item.size,
      tags: meta.tags,
      imageUrl: item.download_url!,
      downloadUrl: item.download_url!,
      sourceUrl: item.html_url,
      fileName: item.name,
      sourceType: 'github',
      description: meta.description,
    };
  });
}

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
    try {
      const response = await fetch(wallpaper.downloadUrl);
      if (!response.ok) throw new Error('Fetch failed');
      const blob = await response.blob();
      triggerBlobDownload(blob, wallpaper.fileName);
      return;
    } catch {
      const link = document.createElement('a');
      link.href = wallpaper.downloadUrl;
      link.download = wallpaper.fileName;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      return;
    }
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
