import { useEffect, useState } from 'react';
import {
  Check,
  FolderGit2,
  Lock,
  LogOut,
  Trash2,
  Unlink,
  Upload,
  X,
} from 'lucide-react';
import { AdminStatus, Wallpaper } from '../types/wallpaper';
import { formatFileSize } from '../utils/wallpaperSource';

interface AdminModalProps {
  isOpen: boolean;
  adminToken: string | null;
  wallpapers: Wallpaper[];
  existingCategories: string[];
  onClose: () => void;
  onTokenChange: (token: string | null) => void;
  onRefreshWallpapers: () => Promise<void>;
}

const SUGGESTED_CATEGORIES = [
  'Landscapes',
  'Architecture',
  'Abstract',
  'Minimal',
  'Gaming',
  'Monochrome',
];

export function AdminModal({
  isOpen,
  adminToken,
  wallpapers,
  existingCategories,
  onClose,
  onTokenChange,
  onRefreshWallpapers,
}: AdminModalProps) {
  const [status, setStatus] = useState<AdminStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Public GitHub folder sync (zero tokens or env vars required)
  const [repoInput, setRepoInput] = useState('');
  const [branch, setBranch] = useState('main');
  const [folder, setFolder] = useState('src/wallpapers');
  const [configMsg, setConfigMsg] = useState<string | null>(null);
  const [configErr, setConfigErr] = useState<string | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);

  // Wallpaper upload form -> saves directly into src/wallpapers/<Category>/
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [detectedDims, setDetectedDims] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Landscapes');
  const [tagsInput, setTagsInput] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);
  const [uploadErr, setUploadErr] = useState<string | null>(null);

  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setLoadingStatus(true);
    setAuthError(null);
    setUploadMsg(null);
    setUploadErr(null);
    setConfigMsg(null);
    setConfigErr(null);

    fetch('/api/admin/status')
      .then((res) => res.json())
      .then((data: AdminStatus) => {
        setStatus(data);
        if (data.githubConfig) {
          setRepoInput(`${data.githubConfig.owner}/${data.githubConfig.repo}`);
          setBranch(data.githubConfig.branch || 'main');
          setFolder(data.githubConfig.folder || 'src/wallpapers');
        } else {
          setRepoInput('');
          setBranch('main');
          setFolder('src/wallpapers');
        }
      })
      .catch(() => {
        setAuthError('Could not load admin status.');
      })
      .finally(() => setLoadingStatus(false));
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const categorySuggestions = Array.from(
    new Set([
      ...existingCategories.filter((c) => c !== 'All'),
      ...SUGGESTED_CATEGORIES,
    ])
  ).slice(0, 8);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!status) return;

    if (!status.isClaimed) {
      if (password.length < 6) {
        setAuthError('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setAuthError('Passwords do not match.');
        return;
      }
    }

    setAuthSubmitting(true);
    try {
      const endpoint = status.isClaimed ? '/api/admin/login' : '/api/admin/claim';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        setAuthError(data.error || 'Authentication failed.');
        return;
      }
      onTokenChange(data.token);
      setPassword('');
      setConfirmPassword('');
      setStatus((prev) => (prev ? { ...prev, isClaimed: true } : prev));
    } catch {
      setAuthError('Network error while signing in.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setConfigErr(null);
    setConfigMsg(null);
    setSavingConfig(true);
    try {
      const res = await fetch('/api/admin/config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ repoInput, branch, folder }),
      });
      const data = (await res.json()) as {
        githubConfig?: AdminStatus['githubConfig'];
        error?: string;
      };
      if (!res.ok) {
        if (res.status === 401) onTokenChange(null);
        setConfigErr(data.error || 'Failed to save public GitHub folder.');
        return;
      }
      setStatus((prev) =>
        prev ? { ...prev, githubConfig: data.githubConfig ?? null } : prev
      );
      if (data.githubConfig) {
        setRepoInput(`${data.githubConfig.owner}/${data.githubConfig.repo}`);
        setBranch(data.githubConfig.branch);
        setFolder(data.githubConfig.folder);
      }
      setConfigMsg('Public GitHub folder connected.');
      await onRefreshWallpapers();
    } catch {
      setConfigErr('Could not save GitHub configuration.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleDisconnectConfig = async () => {
    if (!adminToken) return;
    setConfigErr(null);
    setConfigMsg(null);
    const res = await fetch('/api/admin/config', {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${adminToken}`,
      },
    });
    if (res.ok) {
      setStatus((prev) => (prev ? { ...prev, githubConfig: null } : prev));
      setRepoInput('');
      setBranch('main');
      setFolder('src/wallpapers');
      setConfigMsg('Disconnected public GitHub folder.');
      await onRefreshWallpapers();
    } else if (res.status === 401) {
      onTokenChange(null);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setUploadErr(null);
    setUploadMsg(null);
    if (!file) return;

    if (file.size > 15 * 1024 * 1024) {
      setUploadErr('File exceeds the 15 MB upload limit.');
      return;
    }

    setSelectedFile(file);
    if (!title.trim()) {
      const cleanName = file.name
        .replace(/\.[^.]+$/, '')
        .replace(/[-_]+/g, ' ')
        .trim()
        .replace(/\b\w/g, (c) => c.toUpperCase());
      setTitle(cleanName);
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : null;
      setPreviewDataUrl(result);
      if (result) {
        const img = new Image();
        img.onload = () => setDetectedDims(`${img.naturalWidth} × ${img.naturalHeight}`);
        img.src = result;
      }
    };
    reader.readAsDataURL(file);
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || !selectedFile || !previewDataUrl) {
      setUploadErr('Choose an image file to upload.');
      return;
    }
    setUploadErr(null);
    setUploadMsg(null);
    setUploading(true);

    try {
      const res = await fetch('/api/admin/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          fileName: selectedFile.name,
          base64Data: previewDataUrl,
          title: title.trim() || selectedFile.name,
          category: category.trim() || 'Landscapes',
          tags: tagsInput
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
        }),
      });

      const data = (await res.json()) as {
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        if (res.status === 401) onTokenChange(null);
        setUploadErr(data.error || 'Upload failed.');
        return;
      }

      setUploadMsg(data.message || 'Wallpaper uploaded.');
      setSelectedFile(null);
      setPreviewDataUrl(null);
      setDetectedDims(null);
      setTitle('');
      setTagsInput('');
      await onRefreshWallpapers();
    } catch {
      setUploadErr('Network error during upload.');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (wallpaper: Wallpaper) => {
    if (!adminToken || !wallpaper.repoPath || wallpaper.sourceType !== 'local-repo') return;
    setDeletingId(wallpaper.id);
    try {
      const res = await fetch('/api/admin/wallpaper', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          repoPath: wallpaper.repoPath,
        }),
      });
      if (res.ok) {
        await onRefreshWallpapers();
      } else if (res.status === 401) {
        onTokenChange(null);
      }
    } finally {
      setDeletingId(null);
    }
  };

  const localWallpapers = wallpapers.filter((w) => w.sourceType === 'local-repo');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Admin wallpaper upload and folder manager"
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/80 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 shadow-2xl p-6 md:p-8"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 pb-5 border-b border-zinc-200 dark:border-zinc-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-zinc-900 dark:text-zinc-100">
              {adminToken ? <Upload className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
            </div>
            <div>
              <h2 className="font-serif text-xl font-medium tracking-tight text-zinc-950 dark:text-white">
                Admin · Wallpaper Manager
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Upload to <code className="font-mono">src/wallpapers/</code> or sync a public GitHub folder.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {adminToken && (
              <button
                type="button"
                onClick={() => onTokenChange(null)}
                className="min-h-[40px] px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close admin panel"
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-950 dark:hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {loadingStatus ? (
          <div className="py-12 text-center text-sm text-zinc-500 dark:text-zinc-400">
            Checking admin status...
          </div>
        ) : !adminToken ? (
          <form onSubmit={handleAuthSubmit} className="mt-6 max-w-md space-y-4">
            <div>
              <h3 className="text-base font-semibold text-zinc-950 dark:text-white">
                {status?.isClaimed ? 'Admin Sign In' : 'Create Admin Password'}
              </h3>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                {status?.isClaimed
                  ? 'Enter your admin password to upload or manage wallpapers.'
                  : 'Set your admin password once to lock upload and folder management controls.'}
              </p>
            </div>

            <div>
              <label
                htmlFor="admin-password"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
              >
                Password
              </label>
              <input
                id="admin-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter admin password"
                className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              />
            </div>

            {!status?.isClaimed && (
              <div>
                <label
                  htmlFor="admin-confirm-password"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                >
                  Confirm Password
                </label>
                <input
                  id="admin-confirm-password"
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                />
              </div>
            )}

            {authError && (
              <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={authSubmitting}
              className="min-h-[42px] px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
            >
              {authSubmitting
                ? 'Verifying…'
                : status?.isClaimed
                  ? 'Unlock Admin'
                  : 'Save Password & Continue'}
            </button>
          </form>
        ) : (
          <div className="mt-6 space-y-8">
            {/* Step 1: Upload Wallpaper to src/wallpapers/<Category>/ */}
            <form onSubmit={handleUploadSubmit} className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">
                  Upload New PC Wallpaper
                </h3>
                <span className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                  src/wallpapers/{category.trim() || 'Landscapes'}/
                </span>
              </div>

              <label
                htmlFor="wallpaper-file-input"
                className="block rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 hover:border-blue-600 dark:hover:border-blue-500 bg-zinc-50 dark:bg-zinc-900/50 p-5 text-center cursor-pointer transition-colors"
              >
                {previewDataUrl ? (
                  <div className="flex flex-col sm:flex-row items-center gap-4 text-left">
                    <img
                      src={previewDataUrl}
                      alt="Selected wallpaper preview"
                      className="w-40 aspect-video object-cover rounded-lg border border-zinc-200 dark:border-zinc-800 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {selectedFile?.name}
                      </p>
                      <p className="mt-1 text-xs font-mono text-zinc-500 dark:text-zinc-400">
                        {detectedDims || 'Detecting dimensions'}
                        {selectedFile ? ` · ${formatFileSize(selectedFile.size)}` : ''}
                      </p>
                      <p className="mt-1.5 text-xs text-blue-600 dark:text-blue-400">
                        Click to choose a different file
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="py-3">
                    <Upload className="w-5 h-5 mx-auto text-zinc-400" />
                    <p className="mt-2 text-sm font-medium text-zinc-800 dark:text-zinc-200">
                      Choose a PC wallpaper image
                    </p>
                    <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                      PNG, JPEG, WEBP, or AVIF up to 15 MB
                    </p>
                  </div>
                )}
                <input
                  id="wallpaper-file-input"
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/avif"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="upload-title"
                    className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                  >
                    Wallpaper Title
                  </label>
                  <input
                    id="upload-title"
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Dolomites Blue Hour"
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  />
                </div>

                <div>
                  <label
                    htmlFor="upload-category"
                    className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                  >
                    Category Folder
                  </label>
                  <input
                    id="upload-category"
                    type="text"
                    required
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    placeholder="Landscapes"
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {categorySuggestions.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`px-2.5 py-1 rounded-md border text-xs transition-colors cursor-pointer ${
                      category.toLowerCase() === cat.toLowerCase()
                        ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                        : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:border-zinc-400'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div>
                <label
                  htmlFor="upload-tags"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                >
                  Tags (comma-separated)
                </label>
                <input
                  id="upload-tags"
                  type="text"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  placeholder="alpine, mist, 4k"
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                />
              </div>

              {uploadErr && (
                <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                  {uploadErr}
                </p>
              )}
              {uploadMsg && (
                <p className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                  <Check className="w-4 h-4 shrink-0" />
                  <span>{uploadMsg}</span>
                </p>
              )}

              <button
                type="submit"
                disabled={uploading || !selectedFile}
                className="min-h-[44px] px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
              >
                <Upload className="w-4 h-4" />
                <span>{uploading ? 'Uploading…' : 'Upload Wallpaper'}</span>
              </button>
            </form>

            {/* Step 2: Optional Public GitHub Folder Sync */}
            <form
              onSubmit={handleSaveConfig}
              className="pt-6 border-t border-zinc-200 dark:border-zinc-800 space-y-4"
            >
              <div>
                <h3 className="text-sm font-semibold text-zinc-950 dark:text-white flex items-center gap-2">
                  <FolderGit2 className="w-4 h-4" />
                  <span>Public GitHub Folder Sync (Optional)</span>
                </h3>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                  Files uploaded directly to <code className="font-mono">src/wallpapers/</code> appear automatically. You can also connect a public GitHub folder URL below to mirror images uploaded on GitHub.com.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="gh-repo-url"
                    className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                  >
                    Public Repo (owner/repo or URL)
                  </label>
                  <input
                    id="gh-repo-url"
                    type="text"
                    value={repoInput}
                    onChange={(e) => setRepoInput(e.target.value)}
                    placeholder="username/wall7vn"
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-mono text-zinc-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  />
                </div>
                <div>
                  <label
                    htmlFor="gh-branch"
                    className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                  >
                    Branch
                  </label>
                  <input
                    id="gh-branch"
                    type="text"
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                    placeholder="main"
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-mono text-zinc-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  />
                </div>
                <div>
                  <label
                    htmlFor="gh-folder"
                    className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                  >
                    Folder
                  </label>
                  <input
                    id="gh-folder"
                    type="text"
                    value={folder}
                    onChange={(e) => setFolder(e.target.value)}
                    placeholder="src/wallpapers"
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-mono text-zinc-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  />
                </div>
              </div>

              {configErr && (
                <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                  {configErr}
                </p>
              )}
              {configMsg && (
                <p className="text-xs text-emerald-700 dark:text-emerald-400">{configMsg}</p>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={savingConfig || !repoInput.trim()}
                  className="min-h-[40px] px-4 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-semibold text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {savingConfig ? 'Saving…' : 'Connect Public Folder'}
                </button>

                {status?.githubConfig && (
                  <button
                    type="button"
                    onClick={() => void handleDisconnectConfig()}
                    className="min-h-[40px] px-3.5 py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Unlink className="w-3.5 h-3.5" />
                    <span>Disconnect</span>
                  </button>
                )}
              </div>
            </form>

            {/* Step 3: Manage Stored Wallpapers in src/wallpapers/ */}
            {localWallpapers.length > 0 && (
              <div className="pt-6 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
                <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">
                  Uploaded in src/wallpapers/ ({localWallpapers.length})
                </h3>
                <div className="divide-y divide-zinc-200 dark:divide-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
                  {localWallpapers.map((item) => (
                    <div
                      key={item.id}
                      className="p-3 flex items-center justify-between gap-3 bg-white dark:bg-zinc-950"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={item.imageUrl}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="w-16 aspect-video object-cover rounded border border-zinc-200 dark:border-zinc-800 shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                            {item.title}
                          </p>
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                            {item.category} · {item.tags.map((t) => `#${t}`).join(' ')}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleDelete(item)}
                        disabled={deletingId === item.id}
                        aria-label={`Delete ${item.title}`}
                        className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 inline-flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{deletingId === item.id ? 'Removing' : 'Delete'}</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
