import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { NextFunction, Request, Response } from 'express';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const WORKSPACE_ROOT = process.cwd();
const DATA_DIR = path.resolve(WORKSPACE_ROOT, 'data');
const LOCAL_WALLPAPERS_DIR = path.resolve(WORKSPACE_ROOT, 'wallpapers');
const SRC_WALLPAPERS_DIR = path.resolve(WORKSPACE_ROOT, 'src', 'wallpapers');
const GITHUB_CONFIG_FILE = path.resolve(DATA_DIR, 'github-config.json');
const ADMIN_AUTH_FILE = path.resolve(DATA_DIR, 'admin-auth.json');

const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

const IMAGE_EXT_REGEX = /\.(jpe?g|png|webp|avif)$/i;
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB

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
  downloadUrl: string;
  sourceUrl?: string;
  fileName: string;
  repoPath?: string;
  sha?: string;
  sourceType: 'github' | 'local-repo';
  description?: string;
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

function parseRepoString(raw: string, branch = 'main', folder = 'wallpapers'): GitHubConfig | null {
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

function getGitHubConfig(): GitHubConfig | null {
  try {
    if (fs.existsSync(GITHUB_CONFIG_FILE)) {
      const raw = JSON.parse(fs.readFileSync(GITHUB_CONFIG_FILE, 'utf8')) as Partial<GitHubConfig>;
      const valid = validateGitHubConfig(raw);
      if (valid) return valid;
    }
  } catch {
    // ignore invalid stored config
  }

  const envRepo = process.env.GITHUB_REPO?.trim();
  if (envRepo) {
    return parseRepoString(
      envRepo,
      process.env.GITHUB_BRANCH?.trim() || 'main',
      process.env.GITHUB_FOLDER?.trim() || 'wallpapers'
    );
  }
  return null;
}

function saveGitHubConfig(config: GitHubConfig): void {
  ensureDir(DATA_DIR);
  fs.writeFileSync(GITHUB_CONFIG_FILE, JSON.stringify(config, null, 2), 'utf8');
}

function getAdminAuthRecord(): AdminAuthRecord | null {
  try {
    if (fs.existsSync(ADMIN_AUTH_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(ADMIN_AUTH_FILE, 'utf8')) as AdminAuthRecord;
      if (parsed.salt && parsed.hash) return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function verifyPassword(password: string): boolean {
  const envPass = process.env.ADMIN_PASSWORD?.trim();
  if (envPass) {
    const a = crypto.createHash('sha256').update(password).digest();
    const b = crypto.createHash('sha256').update(envPass).digest();
    return crypto.timingSafeEqual(a, b);
  }

  const record = getAdminAuthRecord();
  if (!record) return false;
  const candidate = Buffer.from(hashPassword(password, record.salt), 'hex');
  const stored = Buffer.from(record.hash, 'hex');
  if (candidate.length !== stored.length) return false;
  return crypto.timingSafeEqual(candidate, stored);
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
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminToken(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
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
  defaultArtist = 'Admin Collection'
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

function scanLocalDirectory(baseDir: string, urlPrefix: string): ServerWallpaper[] {
  if (!fs.existsSync(baseDir)) return [];
  const results: ServerWallpaper[] = [];

  const entries = fs.readdirSync(baseDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isFile() && IMAGE_EXT_REGEX.test(entry.name)) {
      const fullPath = path.resolve(baseDir, entry.name);
      const stat = fs.statSync(fullPath);
      const meta = parseFileMetadata(entry.name, undefined, undefined, 'Local Repository');
      const encodedName = encodeURIComponent(entry.name);
      results.push({
        id: `local:${entry.name}`,
        slug: slugify(meta.title) || slugify(entry.name),
        title: meta.title,
        artist: meta.artist,
        category: meta.category,
        orientation: 'widescreen',
        aspectRatio: '16:9',
        nativeResolution: 'Original Upload',
        sizeBytes: stat.size,
        tags: meta.tags,
        imageUrl: `${urlPrefix}/${encodedName}`,
        downloadUrl: `${urlPrefix}/${encodedName}`,
        fileName: entry.name,
        repoPath: entry.name,
        sourceType: 'local-repo',
        description: meta.description,
      });
    } else if (entry.isDirectory()) {
      const subDir = path.resolve(baseDir, entry.name);
      const subEntries = fs.readdirSync(subDir, { withFileTypes: true });
      for (const sub of subEntries) {
        if (sub.isFile() && IMAGE_EXT_REGEX.test(sub.name)) {
          const fullPath = path.resolve(subDir, sub.name);
          const stat = fs.statSync(fullPath);
          const meta = parseFileMetadata(sub.name, entry.name, undefined, 'Local Repository');
          const rel = `${entry.name}/${sub.name}`;
          const encodedRel = `${encodeURIComponent(entry.name)}/${encodeURIComponent(sub.name)}`;
          results.push({
            id: `local:${rel}`,
            slug: slugify(meta.title) || slugify(sub.name),
            title: meta.title,
            artist: meta.artist,
            category: meta.category,
            orientation: 'widescreen',
            aspectRatio: '16:9',
            nativeResolution: 'Original Upload',
            sizeBytes: stat.size,
            tags: meta.tags,
            imageUrl: `${urlPrefix}/${encodedRel}`,
            downloadUrl: `${urlPrefix}/${encodedRel}`,
            fileName: sub.name,
            repoPath: rel,
            sourceType: 'local-repo',
            description: meta.description,
          });
        }
      }
    }
  }
  return results;
}

function githubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'Wall7vn-Archive',
  };
  const token = process.env.GITHUB_TOKEN?.trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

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

  const res = await fetch(url, { headers: githubHeaders() });
  if (!res.ok) {
    if (res.status === 404) {
      return [];
    }
    if (res.status === 401 || res.status === 403) {
      throw new Error('GitHub authentication or API rate limit rejected the request.');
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
        ...githubHeaders(),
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
    const meta = parseFileMetadata(
      item.name,
      categoryFolder,
      manifestEntry,
      `${config.owner}/${config.repo}`
    );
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
      downloadUrl: proxiedUrl,
      sourceUrl: item.html_url,
      fileName: item.name,
      repoPath: item.path,
      sha: item.sha,
      sourceType: 'github',
      description: meta.description,
    };
  });
}

function detectImageTypeFromBuffer(buf: Buffer): { valid: boolean; ext: string; mime: string } {
  if (buf.length < 12) return { valid: false, ext: '', mime: '' };
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return { valid: true, ext: 'png', mime: 'image/png' };
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { valid: true, ext: 'jpg', mime: 'image/jpeg' };
  }
  // WEBP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { valid: true, ext: 'webp', mime: 'image/webp' };
  }
  // AVIF: ....ftypavif / ftypavis
  if (
    buf.subarray(4, 8).toString('ascii') === 'ftyp' &&
    (buf.subarray(8, 12).toString('ascii') === 'avif' ||
      buf.subarray(8, 12).toString('ascii') === 'avis')
  ) {
    return { valid: true, ext: 'avif', mime: 'image/avif' };
  }
  return { valid: false, ext: '', mime: '' };
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '22mb' }));

  // Serve locally stored uploads safely
  ensureDir(LOCAL_WALLPAPERS_DIR);
  app.use('/uploads', express.static(LOCAL_WALLPAPERS_DIR, { fallthrough: true }));

  // Public: Fetch all wallpapers from configured GitHub repo folder + local wallpapers folder
  app.get('/api/wallpapers', async (_req: Request, res: Response) => {
    try {
      const config = getGitHubConfig();
      const localItems = scanLocalDirectory(LOCAL_WALLPAPERS_DIR, '/uploads');
      const githubItems = config ? await fetchGitHubWallpapers(config) : [];

      res.json({
        wallpapers: [...githubItems, ...localItems],
        githubConfig: config,
        hasGitHubToken: Boolean(process.env.GITHUB_TOKEN?.trim()),
      });
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error ? err.message : 'Unable to load wallpapers from GitHub.',
        wallpapers: scanLocalDirectory(LOCAL_WALLPAPERS_DIR, '/uploads'),
        githubConfig: getGitHubConfig(),
        hasGitHubToken: Boolean(process.env.GITHUB_TOKEN?.trim()),
      });
    }
  });

  // Public proxy for GitHub repository images (supports private repos safely without leaking GITHUB_TOKEN)
  app.get('/api/github-image', async (req: Request, res: Response) => {
    const config = getGitHubConfig();
    if (!config) {
      res.status(404).send('GitHub repository not configured.');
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
          ...githubHeaders(),
          Accept: 'application/vnd.github.raw+json',
        },
      });
      if (!ghRes.ok) {
        res.status(ghRes.status).send('Image could not be retrieved from GitHub.');
        return;
      }

      const arrayBuffer = await ghRes.arrayBuffer();
      const buf = Buffer.from(arrayBuffer);
      const detected = detectImageTypeFromBuffer(buf);
      res.setHeader('Content-Type', detected.valid ? detected.mime : 'application/octet-stream');
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.send(buf);
    } catch {
      res.status(502).send('Failed to fetch image from GitHub.');
    }
  });

  // Admin status & auth endpoints
  app.get('/api/admin/status', (_req: Request, res: Response) => {
    const hasEnvPassword = Boolean(process.env.ADMIN_PASSWORD?.trim());
    const hasClaimedHash = Boolean(getAdminAuthRecord());
    res.json({
      isClaimed: hasEnvPassword || hasClaimedHash,
      hasEnvPassword,
      hasGitHubToken: Boolean(process.env.GITHUB_TOKEN?.trim()),
      githubConfig: getGitHubConfig(),
    });
  });

  app.post('/api/admin/claim', (req: Request, res: Response) => {
    if (process.env.ADMIN_PASSWORD?.trim() || getAdminAuthRecord()) {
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
  });

  app.post('/api/admin/login', (req: Request, res: Response) => {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!verifyPassword(password)) {
      res.status(401).json({ error: 'Incorrect admin password.' });
      return;
    }
    res.json({ token: signAdminToken() });
  });

  // Admin: Save target GitHub repo & folder configuration
  app.post('/api/admin/config', requireAdmin, (req: Request, res: Response) => {
    const repoInput = typeof req.body?.repoInput === 'string' ? req.body.repoInput : '';
    const branch = typeof req.body?.branch === 'string' ? req.body.branch : 'main';
    const folder = typeof req.body?.folder === 'string' ? req.body.folder : 'wallpapers';

    const parsed = parseRepoString(repoInput, branch, folder);
    if (!parsed) {
      res.status(400).json({
        error: 'Enter a valid GitHub repository (owner/repo) or folder URL.',
      });
      return;
    }

    saveGitHubConfig(parsed);
    res.json({ githubConfig: parsed });
  });

  // Admin: Upload PC wallpaper directly to GitHub repo folder (or local wallpapers/ if token not set yet)
  app.post('/api/admin/upload', requireAdmin, async (req: Request, res: Response) => {
    try {
      const rawData = typeof req.body?.base64Data === 'string' ? req.body.base64Data : '';
      const rawTitle = typeof req.body?.title === 'string' ? req.body.title : '';
      const rawCategory = typeof req.body?.category === 'string' ? req.body.category : 'General';
      const rawTags: string[] = Array.isArray(req.body?.tags)
        ? (req.body.tags as unknown[]).map((t) => String(t))
        : typeof req.body?.tags === 'string'
          ? (req.body.tags as string).split(/[,]+/)
          : [];

      if (!rawData) {
        res.status(400).json({ error: 'No image file data provided.' });
        return;
      }

      const cleanBase64 = rawData.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
      const buffer = Buffer.from(cleanBase64, 'base64');

      if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
        res.status(400).json({ error: 'Image must be between 1 byte and 15 MB.' });
        return;
      }

      const detected = detectImageTypeFromBuffer(buffer);
      if (!detected.valid) {
        res.status(400).json({ error: 'Unsupported file. Upload PNG, JPEG, WEBP, or AVIF.' });
        return;
      }

      const safeCategory = sanitizeSegment(toTitleCase(rawCategory), 'General');
      const safeSlug = slugify(rawTitle) || `wallpaper-${Date.now()}`;
      const cleanTags = rawTags
        .map((t) => slugify(t))
        .filter(Boolean)
        .slice(0, 10);

      const fileName =
        cleanTags.length > 0
          ? `${safeSlug}__${cleanTags.join('-')}.${detected.ext}`
          : `${safeSlug}.${detected.ext}`;

      const githubToken = process.env.GITHUB_TOKEN?.trim();
      const config = getGitHubConfig();

      if (githubToken && config) {
        const prefix = config.folder ? `${config.folder}/` : '';
        const targetRepoPath = `${prefix}${safeCategory}/${fileName}`;
        const encodedTarget = targetRepoPath
          .split('/')
          .map((s) => encodeURIComponent(s))
          .join('/');

        // Check if file already exists to include sha on update
        let existingSha: string | undefined;
        const checkRes = await fetch(
          `https://api.github.com/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(
            config.repo
          )}/contents/${encodedTarget}?ref=${encodeURIComponent(config.branch)}`,
          { headers: githubHeaders() }
        );
        if (checkRes.ok) {
          const existing = (await checkRes.json()) as { sha?: string };
          existingSha = existing.sha;
        }

        const commitRes = await fetch(
          `https://api.github.com/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(
            config.repo
          )}/contents/${encodedTarget}`,
          {
            method: 'PUT',
            headers: {
              ...githubHeaders(),
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              message: `Upload ${safeCategory}/${fileName} via Wall.7vn`,
              content: buffer.toString('base64'),
              branch: config.branch,
              ...(existingSha ? { sha: existingSha } : {}),
            }),
          }
        );

        if (!commitRes.ok) {
          const errBody = await commitRes.text();
          res.status(commitRes.status).json({
            error: `GitHub upload failed (${commitRes.status}): ${errBody.slice(0, 180)}`,
          });
          return;
        }

        res.json({
          mode: 'github',
          path: targetRepoPath,
          message: `Committed ${targetRepoPath} to ${config.owner}/${config.repo}.`,
        });
        return;
      }

      // Local fallback inside repository wallpapers/ directory if GITHUB_TOKEN is not yet configured
      const categoryDir = safeResolveInside(LOCAL_WALLPAPERS_DIR, safeCategory);
      if (!categoryDir) {
        res.status(400).json({ error: 'Invalid category folder name.' });
        return;
      }
      ensureDir(categoryDir);
      const destFile = safeResolveInside(categoryDir, fileName);
      if (!destFile) {
        res.status(400).json({ error: 'Invalid filename.' });
        return;
      }
      fs.writeFileSync(destFile, buffer);

      res.json({
        mode: 'local',
        path: `${safeCategory}/${fileName}`,
        message: config
          ? 'Saved locally in wallpapers/. Add GITHUB_TOKEN in Settings -> Secrets to push directly to your GitHub repo.'
          : 'Saved locally in wallpapers/. Configure your GitHub repo and GITHUB_TOKEN in Secrets to store directly on GitHub.',
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Upload failed.',
      });
    }
  });

  // Admin: Delete wallpaper from GitHub repo folder or local folder
  app.delete('/api/admin/wallpaper', requireAdmin, async (req: Request, res: Response) => {
    try {
      const sourceType = req.body?.sourceType === 'github' ? 'github' : 'local-repo';
      const repoPath: string =
        typeof req.body?.repoPath === 'string' ? (req.body.repoPath as string).trim() : '';
      const sha: string =
        typeof req.body?.sha === 'string' ? (req.body.sha as string).trim() : '';

      if (!repoPath || repoPath.includes('..')) {
        res.status(400).json({ error: 'Invalid wallpaper path.' });
        return;
      }

      if (sourceType === 'github') {
        const token = process.env.GITHUB_TOKEN?.trim();
        const config = getGitHubConfig();
        if (!token || !config) {
          res.status(400).json({ error: 'GITHUB_TOKEN and repository must be configured to delete from GitHub.' });
          return;
        }
        if (!sha) {
          res.status(400).json({ error: 'Missing GitHub file SHA.' });
          return;
        }
        if (config.folder && !repoPath.startsWith(`${config.folder}/`)) {
          res.status(403).json({ error: 'Cannot delete files outside the configured folder.' });
          return;
        }

        const encodedTarget = repoPath
          .split('/')
          .filter(Boolean)
          .map((s) => encodeURIComponent(s))
          .join('/');

        const delRes = await fetch(
          `https://api.github.com/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(
            config.repo
          )}/contents/${encodedTarget}`,
          {
            method: 'DELETE',
            headers: {
              ...githubHeaders(),
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              message: `Remove ${repoPath} via Wall.7vn`,
              sha,
              branch: config.branch,
            }),
          }
        );

        if (!delRes.ok) {
          res.status(delRes.status).json({ error: `GitHub delete failed (${delRes.status}).` });
          return;
        }

        res.json({ ok: true });
        return;
      }

      const resolvedLocal = safeResolveInside(LOCAL_WALLPAPERS_DIR, repoPath);
      if (!resolvedLocal || !fs.existsSync(resolvedLocal)) {
        res.status(404).json({ error: 'Local wallpaper not found.' });
        return;
      }
      fs.unlinkSync(resolvedLocal);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to delete wallpaper.',
      });
    }
  });

  // Also ignore unused SRC_WALLPAPERS_DIR reference or scan it if present
  void SRC_WALLPAPERS_DIR;

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(WORKSPACE_ROOT, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Wall.7vn server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
