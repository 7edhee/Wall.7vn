export type WallpaperOrientation = 'all' | 'widescreen' | 'ultrawide';

export type ExportFormat = 'original' | 'png' | 'jpeg';

export interface ResolutionPreset {
  id: string;
  label: string;
  width: number;
  height: number;
  category: 'widescreen' | 'ultrawide';
}

export interface GitHubSourceConfig {
  owner: string;
  repo: string;
  branch: string;
  path: string;
}

export interface WallpaperManifestEntry {
  title?: string;
  artist?: string;
  category?: string;
  tags?: string[];
  description?: string;
}

export interface Wallpaper {
  id: string;
  slug: string;
  title: string;
  artist: string;
  category: string;
  orientation: Exclude<WallpaperOrientation, 'all'>;
  aspectRatio: '16:9' | '21:9' | 'custom';
  width?: number;
  height?: number;
  nativeResolution: string;
  sizeBytes?: number;
  tags: string[];
  imageUrl: string;
  downloadUrl: string;
  sourceUrl?: string;
  fileName: string;
  sourceType: 'github' | 'repo-folder';
  description?: string;
}
