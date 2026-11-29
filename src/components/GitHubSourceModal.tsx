import { useEffect, useState } from 'react';
import { FolderGit2, RefreshCw, Unlink, X } from 'lucide-react';
import { GitHubSourceConfig } from '../types/wallpaper';
import { parseGitHubInput } from '../utils/wallpaperSource';

interface GitHubSourceModalProps {
  isOpen: boolean;
  currentConfig: GitHubSourceConfig | null;
  isSyncing: boolean;
  error: string | null;
  onClose: () => void;
  onConnect: (config: GitHubSourceConfig) => Promise<void>;
  onDisconnect: () => void;
}

export function GitHubSourceModal({
  isOpen,
  currentConfig,
  isSyncing,
  error,
  onClose,
  onConnect,
  onDisconnect,
}: GitHubSourceModalProps) {
  const [repoInput, setRepoInput] = useState('');
  const [branch, setBranch] = useState('main');
  const [folderPath, setFolderPath] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (currentConfig) {
      setRepoInput(`${currentConfig.owner}/${currentConfig.repo}`);
      setBranch(currentConfig.branch || 'main');
      setFolderPath(currentConfig.path || '');
    } else {
      setRepoInput('');
      setBranch('main');
      setFolderPath('');
    }
    setValidationError(null);
  }, [isOpen, currentConfig]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);
    const parsed = parseGitHubInput(repoInput, branch, folderPath);
    if (!parsed) {
      setValidationError(
        'Enter a valid GitHub repository (owner/repo) or full folder URL like https://github.com/user/repo/tree/main/wallpapers.'
      );
      return;
    }
    await onConnect(parsed);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Connect GitHub wallpaper folder"
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/80 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 shadow-2xl p-6 md:p-7"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-zinc-900 dark:text-zinc-100">
              <FolderGit2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-serif text-xl font-medium tracking-tight text-zinc-950 dark:text-white">
                Connect GitHub Folder
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Upload PC wallpapers to a public GitHub folder to publish them live.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close GitHub folder settings"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-950 dark:hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="github-repo-input"
              className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
            >
              GitHub Folder URL or Repository (owner/repo)
            </label>
            <input
              id="github-repo-input"
              type="text"
              value={repoInput}
              onChange={(e) => setRepoInput(e.target.value)}
              placeholder="https://github.com/username/wallpapers/tree/main/pc"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="github-branch-input"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
              >
                Branch
              </label>
              <input
                id="github-branch-input"
                type="text"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                placeholder="main"
                className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm font-mono text-zinc-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              />
            </div>

            <div>
              <label
                htmlFor="github-path-input"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
              >
                Folder Path (optional)
              </label>
              <input
                id="github-path-input"
                type="text"
                value={folderPath}
                onChange={(e) => setFolderPath(e.target.value)}
                placeholder="wallpapers"
                className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm font-mono text-zinc-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              />
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-600 dark:text-zinc-400 space-y-1.5 leading-relaxed">
            <p className="font-medium text-zinc-900 dark:text-zinc-200">
              Automatic Categories &amp; Tags
            </p>
            <p>
              Subfolders become <strong className="text-zinc-800 dark:text-zinc-200">Categories</strong> (e.g.{' '}
              <code className="font-mono text-[11px]">Landscapes/peak.jpg</code>).
            </p>
            <p>
              Add tags in filenames using double underscores (e.g.{' '}
              <code className="font-mono text-[11px]">alpine-dusk__mist-dark-4k.jpg</code>) or include an optional{' '}
              <code className="font-mono text-[11px]">manifest.json</code>.
            </p>
          </div>

          {(validationError || error) && (
            <div
              role="alert"
              className="p-3 rounded-lg border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300"
            >
              {validationError || error}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            {currentConfig ? (
              <button
                type="button"
                onClick={() => {
                  onDisconnect();
                  onClose();
                }}
                className="min-h-[42px] px-3.5 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Unlink className="w-3.5 h-3.5" />
                <span>Disconnect</span>
              </button>
            ) : (
              <span />
            )}

            <button
              type="submit"
              disabled={isSyncing}
              className="min-h-[42px] px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-70"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'Syncing Folder…' : 'Sync GitHub Folder'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
