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
  folder: string;
}

export interface AdminStatus {
  isClaimed: boolean;
  hasEnvPassword: boolean;
  hasGitHubToken: boolean;
  githubConfig: GitHubSourceConfig | null;
}

export interface Wallpaper {
  id: string;
  slug: string;
  title: string;
  artist: string;
  category: string;
  orientation: Exclude<WallpaperOrientation, 'all'>;
  aspectRatio: '16:9' | '21:9';
  width?: number;
  height?: number;
  nativeResolution: string;
  sizeBytes?: number;
  tags: string[];
  imageUrl: string;
  downloadUrl: string;
  sourceUrl?: string;
  fileName: string;
  repoPath?: string;
  sha?: string;
  sourceType: 'github' | 'local-repo';
  description?: string;
}
