import child_process from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express, { NextFunction, Request, Response } from 'express';

const PORT = Number(process.env.PORT) || 3000;
const IS_VERCEL = Boolean(process.env.VERCEL);
const WORKSPACE_ROOT = process.cwd();
const SEED_DATA_DIR = path.resolve(WORKSPACE_ROOT, 'data');
const DATA_DIR = IS_VERCEL
  ? path.resolve(os.tmpdir(), 'wall7vn-data')
  : SEED_DATA_DIR;
const SRC_WALLPAPERS_DIR = path.resolve(WORKSPACE_ROOT, 'src', 'wallpapers');
const RUNTIME_WALLPAPERS_DIR = IS_VERCEL
  ? path.resolve(os.tmpdir(), 'wall7vn-wallpapers')
  : SRC_WALLPAPERS_DIR;
const SRC_THUMBNAILS_DIR = path.resolve(WORKSPACE_ROOT, 'src', 'thumbnails');
const RUNTIME_THUMBNAILS_DIR = IS_VERCEL
  ? path.resolve(os.tmpdir(), 'wall7vn-thumbnails')
  : SRC_THUMBNAILS_DIR;
const GITHUB_CONFIG_FILE = path.resolve(DATA_DIR, 'github-config.json');
const ADMIN_AUTH_FILE = path.resolve(DATA_DIR, 'admin-auth.json');
const DOWNLOADS_FILE = path.resolve(DATA_DIR, 'downloads.json');
const DOWNLOAD_ACTIVITY_FILE = path.resolve(DATA_DIR, 'download-activity.json');
const PENDING_SUBMISSIONS_DIR = path.resolve(DATA_DIR, 'pending-submissions');
const PENDING_SUBMISSIONS_FILE = path.resolve(DATA_DIR, 'pending-submissions.json');

const SESSION_SECRET = crypto.randomBytes(32).toString('hex');
const knownWallpaperIds = new Set<string>();

function resolveReadableDataFile(fileName: string): string | null {
  const primary = path.resolve(DATA_DIR, fileName);
  if (fs.existsSync(primary)) return primary;
  if (IS_VERCEL) {
    const seeded = path.resolve(SEED_DATA_DIR, fileName);
    if (fs.existsSync(seeded)) return seeded;
  }
  return null;
}

function getLocalWallpaperDirs(): string[] {
  return IS_VERCEL
    ? [RUNTIME_WALLPAPERS_DIR, SRC_WALLPAPERS_DIR]
    : [SRC_WALLPAPERS_DIR];
}

function resolveReadableWallpaperFile(relPath: string): string | null {
  for (const dir of getLocalWallpaperDirs()) {
    const candidate = safeResolveInside(dir, relPath);
    if (candidate && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return null;
}

function getLocalThumbnailDirs(): string[] {
  return IS_VERCEL
    ? [RUNTIME_THUMBNAILS_DIR, SRC_THUMBNAILS_DIR]
    : [SRC_THUMBNAILS_DIR];
}

function resolveReadableThumbnailFile(relPath: string): string | null {
  for (const dir of getLocalThumbnailDirs()) {
    const candidate = safeResolveInside(dir, relPath);
    if (candidate && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return null;
}

function optimizeAndGenerateThumbnail(fullFilePath: string, relPath: string): void {
  try {
    const isPng = /\.png$/i.test(fullFilePath);
    const tempFile = `${fullFilePath}.tmp`;
    const wallCmd = isPng
      ? `convert "${fullFilePath}" -resize 1920x1080^ -gravity center -extent 1920x1080 "${tempFile}"`
      : `convert "${fullFilePath}" -resize 1920x1080^ -gravity center -extent 1920x1080 -quality 92 "${tempFile}"`;
    child_process.execSync(wallCmd, { stdio: 'pipe' });
    if (fs.existsSync(tempFile)) {
      fs.renameSync(tempFile, fullFilePath);
    }
  } catch {
    // Graceful fallback
  }

  try {
    const thumbTarget = safeResolveInside(RUNTIME_THUMBNAILS_DIR, relPath);
    if (thumbTarget) {
      ensureDir(path.dirname(thumbTarget));
      const tempThumb = `${thumbTarget}.tmp`;
      const isPng = /\.png$/i.test(fullFilePath);
      const thumbCmd = isPng
        ? `convert "${fullFilePath}" -resize 640x360^ -gravity center -extent 640x360 -quality 60 "${tempThumb}"`
        : `convert "${fullFilePath}" -resize 640x360^ -gravity center -extent 640x360 -quality 55 "${tempThumb}"`;
      child_process.execSync(thumbCmd, { stdio: 'pipe' });
      if (fs.existsSync(tempThumb)) {
        fs.renameSync(tempThumb, thumbTarget);
      }
    }
  } catch {
    // Graceful fallback
  }
}

function scanAllLocalWallpapers(
  downloadsMap: Record<string, number>,
  activityMap: Record<string, number[]>
): ServerWallpaper[] {
  const seen = new Set<string>();
  const collected: ServerWallpaper[] = [];
  for (const dir of getLocalWallpaperDirs()) {
    for (const item of scanLocalDirectory(dir, '/repo-wallpapers', downloadsMap, activityMap)) {
      const key = item.repoPath || item.fileName;
      if (!seen.has(key)) {
        seen.add(key);
        collected.push(item);
      }
    }
  }
  return collected;
}

const IMAGE_EXT_REGEX = /\.(jpe?g|png|webp|avif)$/i;
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB
const MAX_PENDING_SUBMISSIONS = 50;

interface GitHubConfig {
  owner: string;
  repo: string;
  branch: string;
  folder: string;
}

interface AdminAuthRecord {
  salt: string;
  hash: string;
}

interface GitHubContentItem {
  name: string;
  path: string;
  sha: string;
  size: number;
  type: 'file' | 'dir';
  download_url: string | null;
  html_url: string;
}

interface ManifestEntry {
  title?: string;
  artist?: string;
  category?: string;
  tags?: string[];
  description?: string;
  uploadedAt?: number;
}

interface ServerWallpaper {
  id: string;
  slug: string;
  title: string;
  artist: string;
  category: string;
  orientation: 'widescreen' | 'ultrawide';
  aspectRatio: '16:9' | '21:9';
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

interface PendingSubmissionRecord {
  id: string;
  title: string;
  category: string;
  tags: string[];
  artist?: string;
  description?: string;
  fileName: string;
  storedFileName: string;
  ext: 'png' | 'jpg';
  mime: 'image/png' | 'image/jpeg';
  sizeBytes: number;
  width?: number;
  height?: number;
  submittedAt: number;
}

function ensureDir(dirPath: string): void {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function safeResolveInside(baseDir: string, targetRelPath: string): string | null {
  const normalizedBase = path.resolve(baseDir);
  const resolved = path.resolve(normalizedBase, targetRelPath);
  if (!resolved.startsWith(normalizedBase + path.sep)) {
    return null;
  }
  return resolved;
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function toTitleCase(input: string): string {
  return input
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function sanitizeSegment(input: string, fallback: string): string {
  const cleaned = input
    .replace(/[^a-zA-Z0-9\s_-]+/g, '')
    .trim()
    .replace(/\s+/g, '-');
  return cleaned || fallback;
}

function validateGitHubConfig(raw: Partial<GitHubConfig>): GitHubConfig | null {
  const owner = (raw.owner ?? '').trim();
  const repo = (raw.repo ?? '').trim();
  const branch = (raw.branch ?? 'main').trim() || 'main';
  const folder = (raw.folder ?? '').trim().replace(/^\/+|\/+$/g, '');

  if (!/^[a-zA-Z0-9_.-]+$/.test(owner)) return null;
  if (!/^[a-zA-Z0-9_.-]+$/.test(repo)) return null;
  if (!/^[a-zA-Z0-9_./-]+$/.test(branch) || branch.includes('..')) return null;
  if (folder && (folder.includes('..') || !/^[a-zA-Z0-9_./-]+$/.test(folder))) {
    return null;
  }

  return { owner, repo, branch, folder };
}

function parseRepoString(
  raw: string,
  branch = 'main',
  folder = 'src/wallpapers'
): GitHubConfig | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    try {
      const url = new URL(trimmed);
      if (url.hostname !== 'github.com' && url.hostname !== 'www.github.com') {
        return null;
      }
      const parts = url.pathname.split('/').filter(Boolean);
      if (parts.length < 2) return null;
      const owner = parts[0];
      const repo = parts[1].replace(/\.git$/, '');
      if (parts[2] === 'tree' && parts.length >= 4) {
        return validateGitHubConfig({
          owner,
          repo,
          branch: parts[3],
          folder: parts.slice(4).join('/'),
        });
      }
      return validateGitHubConfig({ owner, repo, branch, folder });
    } catch {
      return null;
    }
  }

  const parts = trimmed.split('/').filter(Boolean);
  if (parts.length < 2) return null;
  return validateGitHubConfig({
    owner: parts[0],
    repo: parts[1].replace(/\.git$/, ''),
    branch,
    folder: parts.length > 2 ? parts.slice(2).join('/') : folder,
  });
}

const DEFAULT_GITHUB_CONFIG: GitHubConfig = {
  owner: '7edhee',
  repo: 'Wall.7vn',
  branch: 'main',
  folder: 'src/wallpapers',
};

function getGitHubConfig(): GitHubConfig | null {
  try {
    const file = resolveReadableDataFile('github-config.json');
    if (file) {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<GitHubConfig>;
      const valid = validateGitHubConfig(raw);
      if (valid) return valid;
    }
  } catch {
    // Fall back to default
  }
  return DEFAULT_GITHUB_CONFIG;
}

function saveGitHubConfig(config: GitHubConfig): void {
  ensureDir(DATA_DIR);
  fs.writeFileSync(GITHUB_CONFIG_FILE, JSON.stringify(config, null, 2), 'utf8');
}

function deleteGitHubConfig(): void {
  if (fs.existsSync(GITHUB_CONFIG_FILE)) {
    fs.unlinkSync(GITHUB_CONFIG_FILE);
  }
}

function readDownloadsMap(): Record<string, number> {
  try {
    const file = resolveReadableDataFile('downloads.json');
    if (!file) return {};
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        out[k] = Math.floor(v);
      }
    }
    return out;
  } catch {
    return {};
  }
}

function writeDownloadsMap(map: Record<string, number>): void {
  ensureDir(DATA_DIR);
  fs.writeFileSync(DOWNLOADS_FILE, JSON.stringify(map, null, 2), 'utf8');
}

const TRENDING_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function readDownloadActivityMap(): Record<string, number[]> {
  try {
    const file = resolveReadableDataFile('download-activity.json');
    if (!file) return {};
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const cutoff = Date.now() - TRENDING_WINDOW_MS;
    const out: Record<string, number[]> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (Array.isArray(v)) {
        const valid = v
          .filter((ts): ts is number => typeof ts === 'number' && Number.isFinite(ts) && ts >= cutoff)
          .slice(-500);
        if (valid.length > 0) out[k] = valid;
      }
    }
    return out;
  } catch {
    return {};
  }
}

function writeDownloadActivityMap(map: Record<string, number[]>): void {
  ensureDir(DATA_DIR);
  fs.writeFileSync(DOWNLOAD_ACTIVITY_FILE, JSON.stringify(map), 'utf8');
}

function computeTrendingScore(
  id: string,
  totalDownloads: number,
  uploadedAt: number,
  activityMap: Record<string, number[]>
): number {
  const now = Date.now();
  const events = activityMap[id] ?? [];
  let recentScore = 0;
  for (const ts of events) {
    const age = now - ts;
    if (age <= DAY_MS) {
      recentScore += 5;
    } else if (age <= 7 * DAY_MS) {
      recentScore += 2.5;
    } else if (age <= TRENDING_WINDOW_MS) {
      recentScore += 1;
    }
  }
  const ageDays = Math.max(0, (now - uploadedAt) / DAY_MS);
  const freshnessBoost = ageDays <= 7 ? (7 - ageDays) * 0.25 : 0;
  return Number((recentScore + totalDownloads * 0.15 + freshnessBoost).toFixed(2));
}

function incrementDownloadCount(id: string): { downloadCount: number; trendingScore: number } {
  const map = readDownloadsMap();
  const next = (map[id] ?? 0) + 1;
  map[id] = next;
  writeDownloadsMap(map);

  const activity = readDownloadActivityMap();
  const now = Date.now();
  const cutoff = now - TRENDING_WINDOW_MS;
  const list = (activity[id] ?? []).filter((ts) => ts >= cutoff);
  list.push(now);
  activity[id] = list.slice(-500);
  writeDownloadActivityMap(activity);

  return {
    downloadCount: next,
    trendingScore: computeTrendingScore(id, next, now, activity),
  };
}

function migrateDownloadCount(oldId: string, newId: string): void {
  if (oldId === newId) return;
  const map = readDownloadsMap();
  if (typeof map[oldId] === 'number') {
    map[newId] = (map[newId] ?? 0) + map[oldId];
    delete map[oldId];
    writeDownloadsMap(map);
  }
  const activity = readDownloadActivityMap();
  if (Array.isArray(activity[oldId])) {
    activity[newId] = [...(activity[newId] ?? []), ...activity[oldId]].sort((a, b) => a - b).slice(-500);
    delete activity[oldId];
    writeDownloadActivityMap(activity);
  }
}

function removeDownloadCount(id: string): void {
  const map = readDownloadsMap();
  if (id in map) {
    delete map[id];
    writeDownloadsMap(map);
  }
  const activity = readDownloadActivityMap();
  if (id in activity) {
    delete activity[id];
    writeDownloadActivityMap(activity);
  }
}

function readPendingSubmissions(): PendingSubmissionRecord[] {
  try {
    const file = resolveReadableDataFile('pending-submissions.json');
    if (!file) return [];
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    return Array.isArray(parsed) ? (parsed as PendingSubmissionRecord[]) : [];
  } catch {
    return [];
  }
}

function writePendingSubmissions(records: PendingSubmissionRecord[]): void {
  ensureDir(DATA_DIR);
  fs.writeFileSync(PENDING_SUBMISSIONS_FILE, JSON.stringify(records, null, 2), 'utf8');
}

const DEFAULT_ADMIN_RECORD: AdminAuthRecord = {
  salt: '26d5301f327474e9f8a9b4dac4437f2c',
  hash: '7c1f2ed73285618e87d064392abc76bfc33dc1a739ef4f1558747bf8c617ee4a187216d25ffd057cedb4ed361e590aeb0e3f9294860e0ef8513c6be10fa6b36c',
};

function getAdminAuthRecord(): AdminAuthRecord {
  try {
    const file = resolveReadableDataFile('admin-auth.json');
    if (file) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as AdminAuthRecord;
      if (parsed.salt && parsed.hash) return parsed;
    }
  } catch {
    // Fall back to default
  }
  return DEFAULT_ADMIN_RECORD;
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function verifyPassword(password: string): boolean {
  const record = getAdminAuthRecord();
  if (!record) return false;
  const candidate = Buffer.from(hashPassword(password, record.salt), 'hex');
  const stored = Buffer.from(record.hash, 'hex');
  if (candidate.length !== stored.length) return false;
  return crypto.timingSafeEqual(candidate, stored);
}

function getSessionSigningKey(): string {
  if (IS_VERCEL) {
    const record = getAdminAuthRecord();
    if (record) {
      return crypto
        .createHmac('sha256', `wall7vn-session:${record.salt}`)
        .update(record.hash)
        .digest('hex');
    }
  }
  return SESSION_SECRET;
}

function signAdminToken(): string {
  const payload = Buffer.from(
    JSON.stringify({
      role: 'admin',
      exp: Date.now() + 24 * 60 * 60 * 1000,
      jti: crypto.randomBytes(8).toString('hex'),
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSigningKey())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminToken(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSigningKey())
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    return decoded.role === 'admin' && typeof decoded.exp === 'number' && decoded.exp > Date.now();
  } catch {
    return false;
  }
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token || !verifyAdminToken(token)) {
    res.status(401).json({ error: 'Admin authentication required.' });
    return;
  }
  next();
}

function parseFileMetadata(
  fileName: string,
  folderCategory?: string,
  manifestEntry?: ManifestEntry,
  defaultArtist = 'Wall.7vn'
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

  if (baseName.includes('__')) {
    const [rawTitle, rawTags] = baseName.split('__');
    titlePart = rawTitle;
    parsedTags = rawTags
      .split(/[-_,+\s]+/)
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
  } else {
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
    artist: manifestEntry?.artist?.trim() || defaultArtist,
    description: manifestEntry?.description?.trim(),
  };
}

function readLocalManifest(dirPath: string): Record<string, ManifestEntry> {
  const manifestPath = path.resolve(dirPath, 'manifest.json');
  try {
    if (!fs.existsSync(manifestPath)) return {};
    const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, ManifestEntry>) : {};
  } catch {
    return {};
  }
}

function writeLocalManifest(dirPath: string, manifest: Record<string, ManifestEntry>): void {
  const manifestPath = path.resolve(dirPath, 'manifest.json');
  const keys = Object.keys(manifest);
  if (keys.length === 0) {
    if (fs.existsSync(manifestPath)) {
      fs.unlinkSync(manifestPath);
    }
    return;
  }
  ensureDir(dirPath);
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
}

function scanLocalDirectory(
  baseDir: string,
  urlPrefix: string,
  downloadsMap: Record<string, number>,
  activityMap: Record<string, number[]>
): ServerWallpaper[] {
  if (!fs.existsSync(baseDir)) return [];
  const results: ServerWallpaper[] = [];
  const rootManifest = readLocalManifest(baseDir);

  const entries = fs.readdirSync(baseDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isFile() && IMAGE_EXT_REGEX.test(entry.name)) {
      const fullPath = path.resolve(baseDir, entry.name);
      const stat = fs.statSync(fullPath);
      const manifestEntry = rootManifest[entry.name];
      const meta = parseFileMetadata(entry.name, undefined, manifestEntry);
      const encodedName = encodeURIComponent(entry.name);
      const id = `local:${entry.name}`;
      const downloadCount = downloadsMap[id] ?? 0;
      const uploadedAt =
        typeof manifestEntry?.uploadedAt === 'number'
          ? manifestEntry.uploadedAt
          : Math.round(stat.mtimeMs);
      knownWallpaperIds.add(id);
      results.push({
        id,
        slug: slugify(meta.title) || slugify(entry.name),
        title: meta.title,
        artist: meta.artist,
        category: meta.category,
        orientation: 'widescreen',
        aspectRatio: '16:9',
        nativeResolution: '1920 × 1080',
        sizeBytes: stat.size,
        tags: meta.tags,
        imageUrl: `${urlPrefix}/${encodedName}`,
        thumbnailUrl: `/repo-thumbnails/${encodedName}`,
        downloadUrl: `${urlPrefix}/${encodedName}`,
        fileName: entry.name,
        repoPath: entry.name,
        sourceType: 'local-repo',
        description: meta.description,
        downloadCount,
        uploadedAt,
        trendingScore: computeTrendingScore(id, downloadCount, uploadedAt, activityMap),
      });
    } else if (entry.isDirectory()) {
      const subDir = path.resolve(baseDir, entry.name);
      const subManifest = readLocalManifest(subDir);
      const subEntries = fs.readdirSync(subDir, { withFileTypes: true });
      for (const sub of subEntries) {
        if (sub.isFile() && IMAGE_EXT_REGEX.test(sub.name)) {
          const fullPath = path.resolve(subDir, sub.name);
          const stat = fs.statSync(fullPath);
          const rel = `${entry.name}/${sub.name}`;
          const manifestEntry = rootManifest[rel] ?? subManifest[sub.name];
          const meta = parseFileMetadata(sub.name, entry.name, manifestEntry);
          const encodedRel = `${encodeURIComponent(entry.name)}/${encodeURIComponent(sub.name)}`;
          const id = `local:${rel}`;
          const downloadCount = downloadsMap[id] ?? 0;
          const uploadedAt =
            typeof manifestEntry?.uploadedAt === 'number'
              ? manifestEntry.uploadedAt
              : Math.round(stat.mtimeMs);
          knownWallpaperIds.add(id);
          results.push({
            id,
            slug: slugify(meta.title) || slugify(sub.name),
            title: meta.title,
            artist: meta.artist,
            category: meta.category,
            orientation: 'widescreen',
            aspectRatio: '16:9',
            nativeResolution: '1920 × 1080',
            sizeBytes: stat.size,
            tags: meta.tags,
            imageUrl: `${urlPrefix}/${encodedRel}`,
            thumbnailUrl: `/repo-thumbnails/${encodedRel}`,
            downloadUrl: `${urlPrefix}/${encodedRel}`,
            fileName: sub.name,
            repoPath: rel,
            sourceType: 'local-repo',
            description: meta.description,
            downloadCount,
            uploadedAt,
            trendingScore: computeTrendingScore(id, downloadCount, uploadedAt, activityMap),
          });
        }
      }
    }
  }
  return results;
}

const PUBLIC_GITHUB_HEADERS: Record<string, string> = {
  Accept: 'application/vnd.github+json',
  'User-Agent': 'Wall7vn-Archive',
};

async function fetchGitHubDirectory(
  config: GitHubConfig,
  subPath: string
): Promise<GitHubContentItem[]> {
  const encodedPath = subPath
    .split('/')
    .filter(Boolean)
    .map((s) => encodeURIComponent(s))
    .join('/');
  const url = `https://api.github.com/repos/${encodeURIComponent(
    config.owner
  )}/${encodeURIComponent(config.repo)}/contents/${encodedPath}?ref=${encodeURIComponent(
    config.branch
  )}`;

  const res = await fetch(url, { headers: PUBLIC_GITHUB_HEADERS });
  if (!res.ok) {
    if (res.status === 404) {
      return [];
    }
    if (res.status === 403) {
      throw new Error('GitHub public API rate limit reached. Try again shortly.');
    }
    throw new Error(`GitHub API error (${res.status}).`);
  }

  const data = await res.json();
  return Array.isArray(data) ? (data as GitHubContentItem[]) : [];
}

async function fetchGitHubManifest(
  config: GitHubConfig,
  manifestPath: string
): Promise<Record<string, ManifestEntry>> {
  try {
    const encodedPath = manifestPath
      .split('/')
      .filter(Boolean)
      .map((s) => encodeURIComponent(s))
      .join('/');
    const url = `https://api.github.com/repos/${encodeURIComponent(
      config.owner
    )}/${encodeURIComponent(config.repo)}/contents/${encodedPath}?ref=${encodeURIComponent(
      config.branch
    )}`;
    const res = await fetch(url, {
      headers: {
        ...PUBLIC_GITHUB_HEADERS,
        Accept: 'application/vnd.github.raw+json',
      },
    });
    if (!res.ok) return {};
    const parsed = await res.json();
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, ManifestEntry>) : {};
  } catch {
    return {};
  }
}

async function fetchGitHubWallpapers(config: GitHubConfig): Promise<ServerWallpaper[]> {
  const rootItems = await fetchGitHubDirectory(config, config.folder);
  const manifestMap: Record<string, ManifestEntry> = {};

  const rootManifest = rootItems.find(
    (item) => item.type === 'file' && item.name.toLowerCase() === 'manifest.json'
  );
  if (rootManifest) {
    Object.assign(manifestMap, await fetchGitHubManifest(config, rootManifest.path));
  }

  const collected: { item: GitHubContentItem; categoryFolder?: string; relPath: string }[] = [];

  for (const item of rootItems) {
    if (item.type === 'file' && IMAGE_EXT_REGEX.test(item.name)) {
      collected.push({ item, relPath: item.name });
    }
  }

  const subDirs = rootItems.filter((item) => item.type === 'dir').slice(0, 15);
  const subResults = await Promise.all(
    subDirs.map(async (dir) => ({
      dirName: dir.name,
      items: await fetchGitHubDirectory(config, dir.path).catch(() => [] as GitHubContentItem[]),
    }))
  );

  for (const { dirName, items } of subResults) {
    const subManifest = items.find(
      (item) => item.type === 'file' && item.name.toLowerCase() === 'manifest.json'
    );
    if (subManifest) {
      const subEntries = await fetchGitHubManifest(config, subManifest.path);
      for (const [k, v] of Object.entries(subEntries)) {
        manifestMap[`${dirName}/${k}`] = v;
      }
    }

    for (const item of items) {
      if (item.type === 'file' && IMAGE_EXT_REGEX.test(item.name)) {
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
    const meta = parseFileMetadata(item.name, categoryFolder, manifestEntry, 'Wall.7vn');
    const proxiedUrl = `/api/github-image?path=${encodeURIComponent(item.path)}`;

    return {
      id: `gh:${item.sha}:${item.path}`,
      slug: slugify(meta.title) || slugify(item.name),
      title: meta.title,
      artist: meta.artist,
      category: meta.category,
      orientation: 'widescreen',
      aspectRatio: '16:9',
      nativeResolution: 'Original Upload',
      sizeBytes: item.size,
      tags: meta.tags,
      imageUrl: proxiedUrl,
      thumbnailUrl: proxiedUrl,
      downloadUrl: proxiedUrl,
      fileName: item.name,
      repoPath: item.path,
      sourceType: 'github',
      description: meta.description,
    };
  });
}

function detectImageTypeFromBuffer(buf: Buffer): { valid: boolean; ext: string; mime: string } {
  if (buf.length < 12) return { valid: false, ext: '', mime: '' };
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { valid: true, ext: 'png', mime: 'image/png' };
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { valid: true, ext: 'jpg', mime: 'image/jpeg' };
  }
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { valid: true, ext: 'webp', mime: 'image/webp' };
  }
  if (
    buf.subarray(4, 8).toString('ascii') === 'ftyp' &&
    (buf.subarray(8, 12).toString('ascii') === 'avif' ||
      buf.subarray(8, 12).toString('ascii') === 'avis')
  ) {
    return { valid: true, ext: 'avif', mime: 'image/avif' };
  }
  return { valid: false, ext: '', mime: '' };
}

export function createApiApp(): express.Express {
  const app = express();
  app.use(express.json({ limit: '22mb' }));

  // Serve image files stored inside src/wallpapers/ or runtime temp wallpapers safely
  if (!IS_VERCEL) {
    ensureDir(SRC_WALLPAPERS_DIR);
    ensureDir(SRC_THUMBNAILS_DIR);
  }
  app.get('/repo-wallpapers/*', (req: Request, res: Response) => {
    const rawParam = (req.params as Record<string, string>)[0] ?? '';
    const decodedRel = decodeURIComponent(rawParam).replace(/^\/+/, '');
    if (!decodedRel || decodedRel.includes('..') || !IMAGE_EXT_REGEX.test(decodedRel)) {
      res.status(404).send('Not found');
      return;
    }
    const resolved = resolveReadableWallpaperFile(decodedRel);
    if (!resolved) {
      res.status(404).send('Not found');
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(resolved);
  });

  // Low-quality preview thumbnails endpoint for high-speed browsing
  app.get('/repo-thumbnails/*', (req: Request, res: Response) => {
    const rawParam = (req.params as Record<string, string>)[0] ?? '';
    const decodedRel = decodeURIComponent(rawParam).replace(/^\/+/, '');
    if (!decodedRel || decodedRel.includes('..') || !IMAGE_EXT_REGEX.test(decodedRel)) {
      res.status(404).send('Not found');
      return;
    }
    const resolvedThumb = resolveReadableThumbnailFile(decodedRel);
    if (resolvedThumb) {
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.sendFile(resolvedThumb);
      return;
    }
    const resolvedWall = resolveReadableWallpaperFile(decodedRel);
    if (!resolvedWall) {
      res.status(404).send('Not found');
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(resolvedWall);
  });

  // Public: Fetch all wallpapers from src/wallpapers/ + optional public GitHub folder
  app.get('/api/wallpapers', async (_req: Request, res: Response) => {
    const downloadsMap = readDownloadsMap();
    const activityMap = readDownloadActivityMap();
    try {
      const config = getGitHubConfig();
      const localItems = scanAllLocalWallpapers(downloadsMap, activityMap);
      const githubItems = config ? await fetchGitHubWallpapers(config) : [];

      const seenRel = new Set<string>();
      const prefix = config?.folder ? `${config.folder}/` : '';
      const merged: ServerWallpaper[] = [];

      for (const item of localItems) {
        const relKey = item.repoPath || item.fileName;
        seenRel.add(relKey);
        merged.push(item);
      }

      for (const item of githubItems) {
        const relKey =
          prefix && item.repoPath?.startsWith(prefix)
            ? item.repoPath.slice(prefix.length)
            : item.repoPath || item.fileName;
        if (!seenRel.has(relKey)) {
          knownWallpaperIds.add(item.id);
          const downloadCount = downloadsMap[item.id] ?? 0;
          const uploadedAt = 0;
          merged.push({
            ...item,
            downloadCount,
            uploadedAt,
            trendingScore: computeTrendingScore(item.id, downloadCount, uploadedAt, activityMap),
          });
        }
      }

      res.json({ wallpapers: merged });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to load wallpapers.',
        wallpapers: scanAllLocalWallpapers(downloadsMap, activityMap),
      });
    }
  });

  // Public: Record a wallpaper download and return updated persistent count
  app.post('/api/wallpapers/download', async (req: Request, res: Response) => {
    const rawId = typeof req.body?.id === 'string' ? req.body.id.trim() : '';
    if (!rawId || rawId.length > 300) {
      res.status(400).json({ error: 'Invalid wallpaper identifier.' });
      return;
    }

    let isKnown = knownWallpaperIds.has(rawId);
    if (!isKnown && rawId.startsWith('local:')) {
      const rel = rawId.slice('local:'.length);
      if (rel && !rel.includes('..') && IMAGE_EXT_REGEX.test(rel)) {
        const resolved = resolveReadableWallpaperFile(rel);
        if (resolved) {
          knownWallpaperIds.add(rawId);
          isKnown = true;
        }
      }
    } else if (!isKnown && rawId.startsWith('gh:')) {
      const config = getGitHubConfig();
      if (config) {
        try {
          const items = await fetchGitHubWallpapers(config);
          for (const item of items) {
            knownWallpaperIds.add(item.id);
          }
          isKnown = knownWallpaperIds.has(rawId);
        } catch {
          // Handled below via 404
        }
      }
    }

    if (!isKnown) {
      res.status(404).json({ error: 'Wallpaper not found.' });
      return;
    }

    const { downloadCount, trendingScore } = incrementDownloadCount(rawId);
    res.json({ id: rawId, downloadCount, trendingScore });
  });

  // Public proxy for images from the configured public GitHub folder
  app.get('/api/github-image', async (req: Request, res: Response) => {
    const config = getGitHubConfig();
    if (!config) {
      res.status(404).send('Not found.');
      return;
    }

    const reqPath = typeof req.query.path === 'string' ? req.query.path.trim() : '';
    if (
      !reqPath ||
      reqPath.includes('..') ||
      reqPath.startsWith('/') ||
      !IMAGE_EXT_REGEX.test(reqPath)
    ) {
      res.status(400).send('Invalid image path.');
      return;
    }

    if (config.folder && !reqPath.startsWith(`${config.folder}/`) && reqPath !== config.folder) {
      res.status(403).send('Path outside configured wallpaper folder.');
      return;
    }

    const encodedPath = reqPath
      .split('/')
      .filter(Boolean)
      .map((s) => encodeURIComponent(s))
      .join('/');

    const url = `https://api.github.com/repos/${encodeURIComponent(
      config.owner
    )}/${encodeURIComponent(config.repo)}/contents/${encodedPath}?ref=${encodeURIComponent(
      config.branch
    )}`;

    try {
      const ghRes = await fetch(url, {
        headers: {
          ...PUBLIC_GITHUB_HEADERS,
          Accept: 'application/vnd.github.raw+json',
        },
      });
      if (!ghRes.ok) {
        res.status(ghRes.status).send('Image could not be retrieved.');
        return;
      }

      const arrayBuffer = await ghRes.arrayBuffer();
      const buf = Buffer.from(arrayBuffer);
      const detected = detectImageTypeFromBuffer(buf);
      res.setHeader('Content-Type', detected.valid ? detected.mime : 'application/octet-stream');
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.send(buf);
    } catch {
      res.status(502).send('Failed to fetch image.');
    }
  });

  // Public: Submit a PC wallpaper (PNG or JPEG only) into the staging review queue
  app.post(
    '/api/submissions',
    express.raw({ type: ['image/png', 'image/jpeg', 'application/octet-stream'], limit: '16mb' }),
    (req: Request, res: Response) => {
      try {
        const existingQueue = readPendingSubmissions();
        if (existingQueue.length >= MAX_PENDING_SUBMISSIONS) {
          res.status(503).json({
            error: 'The submission queue is temporarily full. Please try again later.',
          });
          return;
        }

        let meta: Record<string, unknown> = {};
        let buffer: Buffer;

        if (Buffer.isBuffer(req.body)) {
          buffer = req.body;
          const rawMetaHeader = req.headers['x-submission-meta'];
          if (typeof rawMetaHeader === 'string' && rawMetaHeader.trim()) {
            try {
              const decoded = Buffer.from(rawMetaHeader.trim(), 'base64').toString('utf8');
              const parsed = JSON.parse(decoded) as unknown;
              if (parsed && typeof parsed === 'object') {
                meta = parsed as Record<string, unknown>;
              }
            } catch {
              res.status(400).json({ error: 'Invalid submission metadata.' });
              return;
            }
          }
        } else {
          meta = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
            string,
            unknown
          >;
          const rawData = typeof meta.base64Data === 'string' ? meta.base64Data : '';
          if (!rawData) {
            res.status(400).json({ error: 'Please select a PNG or JPEG wallpaper file.' });
            return;
          }
          const cleanBase64 = rawData.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
          buffer = Buffer.from(cleanBase64, 'base64');
        }

        const rawTitle = typeof meta.title === 'string' ? meta.title.trim() : '';
        const rawCategory =
          typeof meta.category === 'string' ? meta.category.trim() : 'Landscapes';
        const rawArtist =
          typeof meta.artist === 'string' ? meta.artist.trim().slice(0, 80) : '';
        const rawDescription =
          typeof meta.description === 'string' ? meta.description.trim().slice(0, 400) : '';
        const rawFileName =
          typeof meta.fileName === 'string' ? meta.fileName.trim().slice(0, 140) : '';
        const rawTags: string[] = Array.isArray(meta.tags)
          ? (meta.tags as unknown[]).map((t) => String(t))
          : typeof meta.tags === 'string'
            ? (meta.tags as string).split(/[,]+/)
            : [];

        const rawWidth =
          typeof meta.width === 'number' && Number.isFinite(meta.width)
            ? Math.max(0, Math.round(meta.width))
            : undefined;
        const rawHeight =
          typeof meta.height === 'number' && Number.isFinite(meta.height)
            ? Math.max(0, Math.round(meta.height))
            : undefined;

        if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
          res.status(400).json({ error: 'Image must be between 1 byte and 15 MB.' });
          return;
        }

      const detected = detectImageTypeFromBuffer(buffer);
      if (!detected.valid || (detected.ext !== 'png' && detected.ext !== 'jpg')) {
        res.status(400).json({
          error: 'Only PNG and JPEG (.jpg / .jpeg) wallpaper files are accepted.',
        });
        return;
      }

      const id = crypto.randomBytes(12).toString('hex');
      const storedFileName = `${id}.${detected.ext}`;
      ensureDir(PENDING_SUBMISSIONS_DIR);
      const destFile = safeResolveInside(PENDING_SUBMISSIONS_DIR, storedFileName);
      if (!destFile) {
        res.status(400).json({ error: 'Invalid submission file.' });
        return;
      }

      fs.writeFileSync(destFile, buffer);

      const safeCategory = sanitizeSegment(toTitleCase(rawCategory), 'Landscapes');
      const displayCategory = toTitleCase(rawCategory) || safeCategory;
      const cleanTags = Array.from(
        new Set(rawTags.map((t) => slugify(t)).filter(Boolean))
      ).slice(0, 12);
      const cleanTitle =
        rawTitle.slice(0, 120) ||
        toTitleCase(rawFileName.replace(/\.[^.]+$/, '')) ||
        'Untitled Wallpaper';

      const record: PendingSubmissionRecord = {
        id,
        title: cleanTitle,
        category: displayCategory,
        tags: cleanTags.length > 0 ? cleanTags : [slugify(displayCategory) || 'desktop'],
        ...(rawArtist ? { artist: rawArtist } : {}),
        ...(rawDescription ? { description: rawDescription } : {}),
        fileName: rawFileName || storedFileName,
        storedFileName,
        ext: detected.ext,
        mime: detected.mime as 'image/png' | 'image/jpeg',
        sizeBytes: buffer.length,
        ...(rawWidth ? { width: rawWidth } : {}),
        ...(rawHeight ? { height: rawHeight } : {}),
        submittedAt: Date.now(),
      };

      existingQueue.unshift(record);
      writePendingSubmissions(existingQueue);

      res.status(201).json({
        id,
        message: 'Submitted for review. Your wallpaper will appear in the gallery once approved.',
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Submission failed.',
      });
    }
  });

  // Admin status & password auth endpoints (zero env vars required)
  app.get('/api/admin/status', (_req: Request, res: Response) => {
    res.json({
      isClaimed: true,
      githubConfig: getGitHubConfig(),
      pendingCount: readPendingSubmissions().length,
    });
  });

  app.post('/api/admin/claim', (req: Request, res: Response) => {
    try {
      if (getAdminAuthRecord()) {
        res.status(409).json({ error: 'Admin password has already been claimed.' });
        return;
      }
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (password.length < 6) {
        res.status(400).json({ error: 'Choose an admin password of at least 6 characters.' });
        return;
      }
      ensureDir(DATA_DIR);
      const salt = crypto.randomBytes(16).toString('hex');
      const hash = hashPassword(password, salt);
      fs.writeFileSync(ADMIN_AUTH_FILE, JSON.stringify({ salt, hash }, null, 2), {
        encoding: 'utf8',
        flag: 'wx',
      });
      res.json({ token: signAdminToken() });
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'EEXIST') {
        res.status(409).json({ error: 'Admin password has already been claimed.' });
        return;
      }
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to claim admin access.',
      });
    }
  });

  app.post('/api/admin/login', (req: Request, res: Response) => {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!verifyPassword(password)) {
      res.status(401).json({ error: 'Incorrect admin password.' });
      return;
    }
    res.json({ token: signAdminToken() });
  });

  // Admin: Save or clear optional public GitHub folder sync
  app.post('/api/admin/config', requireAdmin, (req: Request, res: Response) => {
    const repoInput = typeof req.body?.repoInput === 'string' ? req.body.repoInput : '';
    const branch = typeof req.body?.branch === 'string' ? req.body.branch : 'main';
    const folder = typeof req.body?.folder === 'string' ? req.body.folder : 'src/wallpapers';

    const parsed = parseRepoString(repoInput, branch, folder);
    if (!parsed) {
      res.status(400).json({
        error: 'Enter a valid public GitHub repository (owner/repo) or folder URL.',
      });
      return;
    }

    saveGitHubConfig(parsed);
    res.json({ githubConfig: parsed });
  });

  app.delete('/api/admin/config', requireAdmin, (_req: Request, res: Response) => {
    deleteGitHubConfig();
    res.json({ ok: true });
  });

  // Admin: Upload PC wallpaper directly into src/wallpapers/<Category>/<title>__<tags>.<ext>
  // Supports raw binary (with X-Upload-Meta header) as well as JSON { base64Data }
  app.post(
    '/api/admin/upload',
    requireAdmin,
    express.raw({
      type: ['image/png', 'image/jpeg', 'image/webp', 'image/avif', 'application/octet-stream'],
      limit: '16mb',
    }),
    (req: Request, res: Response) => {
      try {
        let meta: Record<string, unknown> = {};
        let buffer: Buffer;

        if (Buffer.isBuffer(req.body)) {
          buffer = req.body;
          const rawMetaHeader = req.headers['x-upload-meta'];
          if (typeof rawMetaHeader === 'string' && rawMetaHeader.trim()) {
            try {
              const decoded = Buffer.from(rawMetaHeader.trim(), 'base64').toString('utf8');
              const parsed = JSON.parse(decoded) as unknown;
              if (parsed && typeof parsed === 'object') {
                meta = parsed as Record<string, unknown>;
              }
            } catch {
              res.status(400).json({ error: 'Invalid upload metadata.' });
              return;
            }
          }
        } else {
          meta = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
            string,
            unknown
          >;
          const rawData = typeof meta.base64Data === 'string' ? meta.base64Data : '';
          if (!rawData) {
            res.status(400).json({ error: 'No image file data provided.' });
            return;
          }
          const cleanBase64 = rawData.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
          buffer = Buffer.from(cleanBase64, 'base64');
        }

        const rawTitle = typeof meta.title === 'string' ? meta.title.trim() : '';
        const rawCategory =
          typeof meta.category === 'string' ? meta.category.trim() : 'Landscapes';
        const rawArtist =
          typeof meta.artist === 'string' ? meta.artist.trim().slice(0, 80) : '';
        const rawDescription =
          typeof meta.description === 'string' ? meta.description.trim().slice(0, 400) : '';
        const rawTags: string[] = Array.isArray(meta.tags)
          ? (meta.tags as unknown[]).map((t) => String(t))
          : typeof meta.tags === 'string'
            ? (meta.tags as string).split(/[,]+/)
            : [];

        if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
          res.status(400).json({ error: 'Image must be between 1 byte and 15 MB.' });
          return;
        }

        const detected = detectImageTypeFromBuffer(buffer);
        if (!detected.valid) {
          res.status(400).json({ error: 'Unsupported file. Upload PNG, JPEG, WEBP, or AVIF.' });
          return;
        }

        const safeCategory = sanitizeSegment(toTitleCase(rawCategory), 'Landscapes');
        const displayCategory = toTitleCase(rawCategory) || safeCategory;
        const safeSlug = slugify(rawTitle) || `wallpaper-${Date.now()}`;
        const cleanTags = Array.from(
          new Set(rawTags.map((t) => slugify(t)).filter(Boolean))
        ).slice(0, 12);

        let fileName =
          cleanTags.length > 0
            ? `${safeSlug}__${cleanTags.join('-')}.${detected.ext}`
            : `${safeSlug}.${detected.ext}`;

        const categoryDir = safeResolveInside(RUNTIME_WALLPAPERS_DIR, safeCategory);
        if (!categoryDir) {
          res.status(400).json({ error: 'Invalid category folder name.' });
          return;
        }
        ensureDir(categoryDir);

        let destFile = safeResolveInside(categoryDir, fileName);
        if (!destFile) {
          res.status(400).json({ error: 'Invalid filename.' });
          return;
        }

        // Avoid overwriting an existing wallpaper when batch-uploading items with matching names
        if (fs.existsSync(destFile)) {
          const suffix = crypto.randomBytes(2).toString('hex');
          fileName =
            cleanTags.length > 0
              ? `${safeSlug}-${suffix}__${cleanTags.join('-')}.${detected.ext}`
              : `${safeSlug}-${suffix}.${detected.ext}`;
          destFile = safeResolveInside(categoryDir, fileName);
          if (!destFile) {
            res.status(400).json({ error: 'Invalid filename.' });
            return;
          }
        }

        fs.writeFileSync(destFile, buffer);
        const relPath = `${safeCategory}/${fileName}`;
        optimizeAndGenerateThumbnail(destFile, relPath);
        const cleanTitle = rawTitle.slice(0, 120) || toTitleCase(safeSlug);
        const manifest = readLocalManifest(RUNTIME_WALLPAPERS_DIR);
        manifest[relPath] = {
          title: cleanTitle,
          category: displayCategory,
          tags: cleanTags.length > 0 ? cleanTags : [slugify(displayCategory) || 'desktop'],
          uploadedAt: Date.now(),
          ...(rawArtist && rawArtist !== 'Wall.7vn' ? { artist: rawArtist } : {}),
          ...(rawDescription ? { description: rawDescription } : {}),
        };
        writeLocalManifest(RUNTIME_WALLPAPERS_DIR, manifest);
        knownWallpaperIds.add(`local:${relPath}`);

        res.json({
          path: `src/wallpapers/${relPath}`,
          repoPath: relPath,
          message: IS_VERCEL
            ? `Saved to temporary runtime storage (${relPath}). Commit to GitHub src/wallpapers/ for permanent deploys.`
            : `Saved to src/wallpapers/${relPath}.`,
        });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Upload failed.',
        });
      }
    }
  );

  // Admin: Edit metadata, category folder, tags, artist, or description of an existing uploaded wallpaper
  app.patch('/api/admin/wallpaper', requireAdmin, (req: Request, res: Response) => {
    try {
      const oldRepoPath: string =
        typeof req.body?.repoPath === 'string' ? (req.body.repoPath as string).trim() : '';

      if (!oldRepoPath || oldRepoPath.includes('..') || !IMAGE_EXT_REGEX.test(oldRepoPath)) {
        res.status(400).json({ error: 'Invalid wallpaper path.' });
        return;
      }

      const srcFile = safeResolveInside(RUNTIME_WALLPAPERS_DIR, oldRepoPath);
      if (!srcFile || !fs.existsSync(srcFile) || !fs.statSync(srcFile).isFile()) {
        if (IS_VERCEL) {
          const bundledFile = safeResolveInside(SRC_WALLPAPERS_DIR, oldRepoPath);
          if (bundledFile && fs.existsSync(bundledFile)) {
            res.status(400).json({
              error: 'Bundled repository files are read-only on Vercel. Edit them directly in your GitHub repository.',
            });
            return;
          }
        }
        res.status(404).json({ error: 'Wallpaper not found.' });
        return;
      }

      const rawTitle = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const rawCategory =
        typeof req.body?.category === 'string' ? req.body.category.trim() : 'Landscapes';
      const rawArtist = typeof req.body?.artist === 'string' ? req.body.artist.trim().slice(0, 80) : '';
      const rawDescription =
        typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 400) : '';
      const rawTags: string[] = Array.isArray(req.body?.tags)
        ? (req.body.tags as unknown[]).map((t) => String(t))
        : typeof req.body?.tags === 'string'
          ? (req.body.tags as string).split(/[,]+/)
          : [];

      if (!rawTitle) {
        res.status(400).json({ error: 'Title cannot be empty.' });
        return;
      }

      const ext = path.extname(srcFile).toLowerCase();
      const safeCategory = sanitizeSegment(toTitleCase(rawCategory), 'Landscapes');
      const displayCategory = toTitleCase(rawCategory) || safeCategory;
      const safeSlug =
        slugify(rawTitle) ||
        slugify(path.basename(srcFile, ext)) ||
        `wallpaper-${Date.now()}`;
      const cleanTags = Array.from(
        new Set(rawTags.map((t) => slugify(t)).filter(Boolean))
      ).slice(0, 12);

      let newFileName =
        cleanTags.length > 0
          ? `${safeSlug}__${cleanTags.join('-')}${ext}`
          : `${safeSlug}${ext}`;

      const targetCategoryDir = safeResolveInside(RUNTIME_WALLPAPERS_DIR, safeCategory);
      if (!targetCategoryDir) {
        res.status(400).json({ error: 'Invalid category folder name.' });
        return;
      }
      ensureDir(targetCategoryDir);

      let destFile = safeResolveInside(targetCategoryDir, newFileName);
      if (!destFile) {
        res.status(400).json({ error: 'Invalid filename.' });
        return;
      }

      if (destFile !== srcFile && fs.existsSync(destFile)) {
        const suffix = crypto.randomBytes(2).toString('hex');
        newFileName =
          cleanTags.length > 0
            ? `${safeSlug}-${suffix}__${cleanTags.join('-')}${ext}`
            : `${safeSlug}-${suffix}${ext}`;
        destFile = safeResolveInside(targetCategoryDir, newFileName);
        if (!destFile) {
          res.status(400).json({ error: 'Invalid filename.' });
          return;
        }
      }

      if (destFile !== srcFile) {
        fs.renameSync(srcFile, destFile);
      }

      const newRepoPath = `${safeCategory}/${newFileName}`;
      const rootManifest = readLocalManifest(RUNTIME_WALLPAPERS_DIR);
      const previousStat = fs.statSync(destFile);
      const previousUploadedAt = rootManifest[oldRepoPath]?.uploadedAt;
      delete rootManifest[oldRepoPath];

      // Clean up any category-level submanifest entry if one existed
      const oldParts = oldRepoPath.split('/');
      let subUploadedAt: number | undefined;
      if (oldParts.length === 2) {
        const oldSubDir = safeResolveInside(RUNTIME_WALLPAPERS_DIR, oldParts[0]);
        if (oldSubDir) {
          const oldSubManifest = readLocalManifest(oldSubDir);
          if (oldParts[1] in oldSubManifest) {
            subUploadedAt = oldSubManifest[oldParts[1]]?.uploadedAt;
            delete oldSubManifest[oldParts[1]];
            writeLocalManifest(oldSubDir, oldSubManifest);
          }
        }
      }

      rootManifest[newRepoPath] = {
        title: rawTitle.slice(0, 120),
        category: displayCategory,
        tags: cleanTags.length > 0 ? cleanTags : [slugify(displayCategory) || 'desktop'],
        uploadedAt: previousUploadedAt ?? subUploadedAt ?? Math.round(previousStat.mtimeMs),
        ...(rawArtist && rawArtist !== 'Wall.7vn' ? { artist: rawArtist } : {}),
        ...(rawDescription ? { description: rawDescription } : {}),
      };
      writeLocalManifest(RUNTIME_WALLPAPERS_DIR, rootManifest);

      migrateDownloadCount(`local:${oldRepoPath}`, `local:${newRepoPath}`);
      knownWallpaperIds.delete(`local:${oldRepoPath}`);
      knownWallpaperIds.add(`local:${newRepoPath}`);

      res.json({
        ok: true,
        repoPath: newRepoPath,
        message: `Updated src/wallpapers/${newRepoPath}.`,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to update wallpaper.',
      });
    }
  });

  // Admin: Delete uploaded wallpaper from src/wallpapers/
  app.delete('/api/admin/wallpaper', requireAdmin, (req: Request, res: Response) => {
    try {
      const repoPath: string =
        typeof req.body?.repoPath === 'string' ? (req.body.repoPath as string).trim() : '';

      if (!repoPath || repoPath.includes('..')) {
        res.status(400).json({ error: 'Invalid wallpaper path.' });
        return;
      }

      const resolvedLocal = safeResolveInside(RUNTIME_WALLPAPERS_DIR, repoPath);
      if (!resolvedLocal || !fs.existsSync(resolvedLocal)) {
        if (IS_VERCEL) {
          const bundledFile = safeResolveInside(SRC_WALLPAPERS_DIR, repoPath);
          if (bundledFile && fs.existsSync(bundledFile)) {
            res.status(400).json({
              error: 'Bundled repository files are read-only on Vercel. Delete them directly from your GitHub repository.',
            });
            return;
          }
        }
        res.status(404).json({ error: 'Wallpaper not found.' });
        return;
      }
      fs.unlinkSync(resolvedLocal);

      const rootManifest = readLocalManifest(RUNTIME_WALLPAPERS_DIR);
      if (repoPath in rootManifest) {
        delete rootManifest[repoPath];
        writeLocalManifest(RUNTIME_WALLPAPERS_DIR, rootManifest);
      }

      removeDownloadCount(`local:${repoPath}`);
      knownWallpaperIds.delete(`local:${repoPath}`);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to delete wallpaper.',
      });
    }
  });

  // Admin: List pending community wallpaper submissions awaiting verification
  app.get('/api/admin/submissions', requireAdmin, (_req: Request, res: Response) => {
    const records = readPendingSubmissions()
      .filter((item) => {
        const resolved = safeResolveInside(PENDING_SUBMISSIONS_DIR, item.storedFileName);
        return Boolean(resolved && fs.existsSync(resolved));
      })
      .map(({ storedFileName: _stored, mime: _mime, ...publicFields }) => publicFields);
    res.json({ submissions: records });
  });

  // Admin: Serve staged submission image bytes (strictly authenticated)
  app.get('/api/admin/submissions/:id/image', requireAdmin, (req: Request, res: Response) => {
    const id = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    if (!/^[a-f0-9]{16,32}$/.test(id)) {
      res.status(400).send('Invalid submission id.');
      return;
    }
    const records = readPendingSubmissions();
    const record = records.find((item) => item.id === id);
    if (!record) {
      res.status(404).send('Submission not found.');
      return;
    }
    const resolved = safeResolveInside(PENDING_SUBMISSIONS_DIR, record.storedFileName);
    if (!resolved || !fs.existsSync(resolved)) {
      res.status(404).send('Submission file missing.');
      return;
    }
    res.setHeader('Content-Type', record.mime);
    res.setHeader('Cache-Control', 'private, no-store');
    res.sendFile(resolved);
  });

  // Admin: Verify, optionally edit metadata, and publish a pending submission into src/wallpapers/
  app.post('/api/admin/submissions/:id/approve', requireAdmin, (req: Request, res: Response) => {
    try {
      const id = typeof req.params.id === 'string' ? req.params.id.trim() : '';
      if (!/^[a-f0-9]{16,32}$/.test(id)) {
        res.status(400).json({ error: 'Invalid submission id.' });
        return;
      }

      const records = readPendingSubmissions();
      const idx = records.findIndex((item) => item.id === id);
      if (idx === -1) {
        res.status(404).json({ error: 'Pending submission not found.' });
        return;
      }

      const record = records[idx];
      const stagedPath = safeResolveInside(PENDING_SUBMISSIONS_DIR, record.storedFileName);
      if (!stagedPath || !fs.existsSync(stagedPath)) {
        records.splice(idx, 1);
        writePendingSubmissions(records);
        res.status(404).json({ error: 'Staged file no longer exists.' });
        return;
      }

      const buffer = fs.readFileSync(stagedPath);
      const detected = detectImageTypeFromBuffer(buffer);
      if (!detected.valid || (detected.ext !== 'png' && detected.ext !== 'jpg')) {
        res.status(400).json({ error: 'Staged file failed PNG/JPEG verification.' });
        return;
      }

      const rawTitle =
        typeof req.body?.title === 'string' && req.body.title.trim()
          ? req.body.title.trim()
          : record.title;
      const rawCategory =
        typeof req.body?.category === 'string' && req.body.category.trim()
          ? req.body.category.trim()
          : record.category;
      const rawArtist =
        typeof req.body?.artist === 'string'
          ? req.body.artist.trim().slice(0, 80)
          : record.artist ?? '';
      const rawDescription =
        typeof req.body?.description === 'string'
          ? req.body.description.trim().slice(0, 400)
          : record.description ?? '';
      const rawTags: string[] = Array.isArray(req.body?.tags)
        ? (req.body.tags as unknown[]).map((t) => String(t))
        : typeof req.body?.tags === 'string'
          ? (req.body.tags as string).split(/[,]+/)
          : record.tags;

      const safeCategory = sanitizeSegment(toTitleCase(rawCategory), 'Landscapes');
      const displayCategory = toTitleCase(rawCategory) || safeCategory;
      const safeSlug = slugify(rawTitle) || `wallpaper-${Date.now()}`;
      const cleanTags = Array.from(
        new Set(rawTags.map((t) => slugify(t)).filter(Boolean))
      ).slice(0, 12);

      let fileName =
        cleanTags.length > 0
          ? `${safeSlug}__${cleanTags.join('-')}.${detected.ext}`
          : `${safeSlug}.${detected.ext}`;

      const categoryDir = safeResolveInside(RUNTIME_WALLPAPERS_DIR, safeCategory);
      if (!categoryDir) {
        res.status(400).json({ error: 'Invalid category folder name.' });
        return;
      }
      ensureDir(categoryDir);

      let destFile = safeResolveInside(categoryDir, fileName);
      if (!destFile) {
        res.status(400).json({ error: 'Invalid destination filename.' });
        return;
      }

      if (fs.existsSync(destFile)) {
        const suffix = crypto.randomBytes(2).toString('hex');
        fileName =
          cleanTags.length > 0
            ? `${safeSlug}-${suffix}__${cleanTags.join('-')}.${detected.ext}`
            : `${safeSlug}-${suffix}.${detected.ext}`;
        destFile = safeResolveInside(categoryDir, fileName);
        if (!destFile) {
          res.status(400).json({ error: 'Invalid destination filename.' });
          return;
        }
      }

      fs.writeFileSync(destFile, buffer);
      fs.unlinkSync(stagedPath);

      const relPath = `${safeCategory}/${fileName}`;
      optimizeAndGenerateThumbnail(destFile, relPath);
      const manifest = readLocalManifest(RUNTIME_WALLPAPERS_DIR);
      manifest[relPath] = {
        title: rawTitle.slice(0, 120),
        category: displayCategory,
        tags: cleanTags.length > 0 ? cleanTags : [slugify(displayCategory) || 'desktop'],
        uploadedAt: Date.now(),
        ...(rawArtist && rawArtist !== 'Wall.7vn' ? { artist: rawArtist } : {}),
        ...(rawDescription ? { description: rawDescription } : {}),
      };
      writeLocalManifest(RUNTIME_WALLPAPERS_DIR, manifest);
      knownWallpaperIds.add(`local:${relPath}`);

      records.splice(idx, 1);
      writePendingSubmissions(records);

      res.json({
        ok: true,
        repoPath: relPath,
        message: IS_VERCEL
          ? `Verified and published to temporary runtime storage (${relPath}).`
          : `Verified and published to src/wallpapers/${relPath}.`,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to approve submission.',
      });
    }
  });

  // Admin: Reject and delete a pending submission
  app.delete('/api/admin/submissions/:id', requireAdmin, (req: Request, res: Response) => {
    try {
      const id = typeof req.params.id === 'string' ? req.params.id.trim() : '';
      if (!/^[a-f0-9]{16,32}$/.test(id)) {
        res.status(400).json({ error: 'Invalid submission id.' });
        return;
      }

      const records = readPendingSubmissions();
      const idx = records.findIndex((item) => item.id === id);
      if (idx === -1) {
        res.status(404).json({ error: 'Pending submission not found.' });
        return;
      }

      const [removed] = records.splice(idx, 1);
      const stagedPath = safeResolveInside(PENDING_SUBMISSIONS_DIR, removed.storedFileName);
      if (stagedPath && fs.existsSync(stagedPath)) {
        fs.unlinkSync(stagedPath);
      }
      writePendingSubmissions(records);

      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to reject submission.',
      });
    }
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status =
      typeof (err as { status?: unknown })?.status === 'number'
        ? (err as { status: number }).status
        : typeof (err as { statusCode?: unknown })?.statusCode === 'number'
          ? (err as { statusCode: number }).statusCode
          : 500;
    const message = err instanceof Error ? err.message : 'Internal server error.';
    if (!res.headersSent) {
      res.status(status).json({ error: message });
    }
  });

  return app;
}
