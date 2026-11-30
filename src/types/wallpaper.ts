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
  githubConfig: GitHubSourceConfig | null;
  pendingCount?: number;
}

export interface PendingSubmission {
  id: string;
  title: string;
  category: string;
  tags: string[];
  artist?: string;
  description?: string;
  fileName: string;
  ext: 'png' | 'jpg';
  sizeBytes: number;
  width?: number;
  height?: number;
  submittedAt: number;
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
  thumbnailUrl?: string;
  downloadUrl: string;
  sourceUrl?: string;
  fileName: string;
  repoPath?: string;
  sourceType: 'github' | 'local-repo';
  description?: string;
  downloadCount?: number;
  uploadedAt?: number;
  trendingScore?: number;
}
