import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  FolderGit2,
  Lock,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Unlink,
  Upload,
  X,
} from 'lucide-react';
import { AdminStatus, PendingSubmission, Wallpaper } from '../types/wallpaper';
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

interface BatchUploadItem {
  localId: string;
  file: File;
  previewDataUrl: string;
  detectedDims: string | null;
  title: string;
  category: string;
  tagsInput: string;
  artist: string;
  description: string;
  status: 'pending' | 'uploading' | 'done' | 'error';
  error?: string;
  savedPath?: string;
}

interface EditDraft {
  repoPath: string;
  title: string;
  category: string;
  tagsInput: string;
  artist: string;
  description: string;
}

const SUGGESTED_CATEGORIES = [
  'Anime',
  'Pop Culture',
  'Landscapes',
  'Gaming',
  'Sci-Fi',
  'Minimalist',
  'Abstract',
  'Cyberpunk',
];

const MAX_FILE_BYTES = 15 * 1024 * 1024;

function parseDefaultsFromFilename(fileName: string): { title: string; tagsInput: string } {
  const withoutExt = fileName.replace(/\.[^.]+$/, '');
  let titlePart = withoutExt;
  let tags: string[] = [];

  if (withoutExt.includes('__')) {
    const [rawTitle, rawTags] = withoutExt.split('__');
    titlePart = rawTitle;
    tags = rawTags
      .split(/[-_,+\s]+/)
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
  } else {
    const bracketMatch = withoutExt.match(/^(.*?)\s*\[([^\]]+)\]\s*$/);
    if (bracketMatch) {
      titlePart = bracketMatch[1];
      tags = bracketMatch[2]
        .split(/[,+\s]+/)
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);
    }
  }

  const cleanTitle = titlePart
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());

  return {
    title: cleanTitle || fileName,
    tagsInput: Array.from(new Set(tags)).join(', '),
  };
}

function readFilePreview(file: File): Promise<{ dataUrl: string; dims: string | null }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : null;
      if (!result) {
        reject(new Error('Invalid image file.'));
        return;
      }
      const img = new Image();
      img.onload = () => resolve({ dataUrl: result, dims: `${img.naturalWidth} × ${img.naturalHeight}` });
      img.onerror = () => resolve({ dataUrl: result, dims: null });
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}

function SubmissionThumb({
  submissionId,
  adminToken,
  alt,
}: {
  submissionId: string;
  adminToken: string;
  alt: string;
}) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;

    fetch(`/api/admin/submissions/${encodeURIComponent(submissionId)}/image`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    })
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (!active || !blob) return;
        createdUrl = URL.createObjectURL(blob);
        setBlobUrl(createdUrl);
      })
      .catch(() => {
        // Ignore preview error
      });

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [submissionId, adminToken]);

  if (!blobUrl) {
    return (
      <div className="w-32 aspect-video rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900 flex items-center justify-center text-[11px] text-zinc-400 shrink-0">
        Loading…
      </div>
    );
  }

  return (
    <img
      src={blobUrl}
      alt={alt}
      className="w-32 aspect-video object-cover rounded-lg border border-zinc-200 dark:border-zinc-800 shrink-0"
    />
  );
}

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

  // Batch upload queue
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [batchQueue, setBatchQueue] = useState<BatchUploadItem[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [batchCategoryHelper, setBatchCategoryHelper] = useState('Landscapes');
  const [batchTagsHelper, setBatchTagsHelper] = useState('');
  const [uploadingBatch, setUploadingBatch] = useState(false);
  const [uploadSummaryMsg, setUploadSummaryMsg] = useState<string | null>(null);
  const [uploadSummaryErr, setUploadSummaryErr] = useState<string | null>(null);

  // Edit & Delete previously uploaded wallpapers
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<EditDraft | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editErr, setEditErr] = useState<string | null>(null);
  const [manageMsg, setManageMsg] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Pending user submissions verification queue
  const [submissions, setSubmissions] = useState<PendingSubmission[]>([]);
  const [submissionEdits, setSubmissionEdits] = useState<
    Record<
      string,
      { title: string; category: string; tagsInput: string; artist: string; description: string }
    >
  >({});
  const [loadingSubmissions, setLoadingSubmissions] = useState(false);
  const [processingSubmissionId, setProcessingSubmissionId] = useState<string | null>(null);
  const [submissionMsg, setSubmissionMsg] = useState<string | null>(null);
  const [submissionErr, setSubmissionErr] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setLoadingStatus(true);
    setAuthError(null);
    setUploadSummaryMsg(null);
    setUploadSummaryErr(null);
    setConfigMsg(null);
    setConfigErr(null);
    setEditErr(null);
    setManageMsg(null);
    setSubmissionMsg(null);
    setSubmissionErr(null);

    fetch('/api/admin/status')
      .then(async (res) => {
        const text = await res.text();
        let data: (AdminStatus & { error?: string }) | null = null;
        if (text.trim().startsWith('{')) {
          try {
            data = JSON.parse(text) as AdminStatus & { error?: string };
          } catch {
            // Non-JSON response
          }
        }
        if (!res.ok || !data) {
          throw new Error(data?.error || `Could not load admin status (HTTP ${res.status}).`);
        }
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
      .catch((err) => {
        setAuthError(err instanceof Error ? err.message : 'Could not load admin status.');
      })
      .finally(() => setLoadingStatus(false));
  }, [isOpen]);

  const loadSubmissions = useCallback(async () => {
    if (!adminToken) return;
    setLoadingSubmissions(true);
    try {
      const res = await fetch('/api/admin/submissions', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.status === 401) {
        onTokenChange(null);
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as { submissions?: PendingSubmission[] };
      const list = Array.isArray(data.submissions) ? data.submissions : [];
      setSubmissions(list);
      setSubmissionEdits((prev) => {
        const next: Record<
          string,
          { title: string; category: string; tagsInput: string; artist: string; description: string }
        > = {};
        for (const item of list) {
          next[item.id] = prev[item.id] ?? {
            title: item.title,
            category: item.category,
            tagsInput: item.tags.join(', '),
            artist: item.artist ?? '',
            description: item.description ?? '',
          };
        }
        return next;
      });
    } finally {
      setLoadingSubmissions(false);
    }
  }, [adminToken, onTokenChange]);

  useEffect(() => {
    if (isOpen && adminToken) {
      void loadSubmissions();
    }
  }, [isOpen, adminToken, loadSubmissions]);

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
      const text = await res.text();
      let data: { token?: string; error?: string } = {};
      if (text.trim().startsWith('{')) {
        try {
          data = JSON.parse(text) as { token?: string; error?: string };
        } catch {
          // Non-JSON response
        }
      }
      if (!res.ok || !data.token) {
        setAuthError(data.error || `Authentication failed (HTTP ${res.status}).`);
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
      const text = await res.text();
      let data: {
        githubConfig?: AdminStatus['githubConfig'];
        error?: string;
      } = {};
      if (text.trim().startsWith('{')) {
        try {
          data = JSON.parse(text) as {
            githubConfig?: AdminStatus['githubConfig'];
            error?: string;
          };
        } catch {
          // Non-JSON response
        }
      }
      if (!res.ok) {
        if (res.status === 401) onTokenChange(null);
        setConfigErr(data.error || `Failed to save public GitHub folder (HTTP ${res.status}).`);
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

  const addFilesToQueue = async (files: FileList | File[]) => {
    setUploadSummaryErr(null);
    setUploadSummaryMsg(null);
    const fileArray = Array.from(files);
    if (fileArray.length === 0) return;

    const skipped: string[] = [];
    const newItems: BatchUploadItem[] = [];

    for (const file of fileArray) {
      if (!/^image\/(png|jpeg|webp|avif)$/i.test(file.type) && !/\.(jpe?g|png|webp|avif)$/i.test(file.name)) {
        skipped.push(`${file.name} (unsupported type)`);
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        skipped.push(`${file.name} (over 15 MB)`);
        continue;
      }

      try {
        const { dataUrl, dims } = await readFilePreview(file);
        const parsed = parseDefaultsFromFilename(file.name);
        newItems.push({
          localId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          file,
          previewDataUrl: dataUrl,
          detectedDims: dims,
          title: parsed.title,
          category: batchCategoryHelper || 'Landscapes',
          tagsInput: parsed.tagsInput,
          artist: '',
          description: '',
          status: 'pending',
        });
      } catch {
        skipped.push(`${file.name} (unreadable)`);
      }
    }

    if (newItems.length > 0) {
      setBatchQueue((prev) => [...prev.filter((item) => item.status !== 'done'), ...newItems]);
    }
    if (skipped.length > 0) {
      setUploadSummaryErr(`Skipped: ${skipped.join(', ')}`);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      void addFilesToQueue(e.target.files);
      e.target.value = '';
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files?.length) {
      void addFilesToQueue(e.dataTransfer.files);
    }
  };

  const updateBatchItem = (localId: string, patch: Partial<BatchUploadItem>) => {
    setBatchQueue((prev) =>
      prev.map((item) => (item.localId === localId ? { ...item, ...patch } : item))
    );
  };

  const removeBatchItem = (localId: string) => {
    setBatchQueue((prev) => prev.filter((item) => item.localId !== localId));
  };

  const applyCategoryToPending = (targetCategory: string) => {
    setBatchCategoryHelper(targetCategory);
    setBatchQueue((prev) =>
      prev.map((item) =>
        item.status === 'pending' || item.status === 'error'
          ? { ...item, category: targetCategory }
          : item
      )
    );
  };

  const appendTagsToPending = () => {
    const extraTags = batchTagsHelper
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
    if (extraTags.length === 0) return;

    setBatchQueue((prev) =>
      prev.map((item) => {
        if (item.status !== 'pending' && item.status !== 'error') return item;
        const current = item.tagsInput
          .split(',')
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean);
        const merged = Array.from(new Set([...current, ...extraTags]));
        return { ...item, tagsInput: merged.join(', ') };
      })
    );
    setBatchTagsHelper('');
  };

  const handleBatchUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;

    const uploadable = batchQueue.filter(
      (item) => item.status === 'pending' || item.status === 'error'
    );
    if (uploadable.length === 0) {
      setUploadSummaryErr('Add at least one image file to upload.');
      return;
    }

    setUploadSummaryErr(null);
    setUploadSummaryMsg(null);
    setUploadingBatch(true);

    let successCount = 0;
    let failCount = 0;
    let unauthorized = false;

    const encodeUtf8Base64 = (obj: Record<string, unknown>): string => {
      const json = JSON.stringify(obj);
      const bytes = new TextEncoder().encode(json);
      let binary = '';
      for (let i = 0; i < bytes.length; i += 1) {
        binary += String.fromCharCode(bytes[i]);
      }
      return btoa(binary);
    };

    const compressToUnderLimit = (
      dataUrl: string,
      targetMaxBytes: number
    ): Promise<Blob | null> =>
      new Promise((resolve) => {
        const img = new Image();
        img.onload = async () => {
          const maxWidth = 3840;
          const scale = img.naturalWidth > maxWidth ? maxWidth / img.naturalWidth : 1;
          const width = Math.max(1, Math.round(img.naturalWidth * scale));
          const height = Math.max(1, Math.round(img.naturalHeight * scale));
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          for (const quality of [0.92, 0.85, 0.78, 0.7]) {
            const blob = await new Promise<Blob | null>((r) =>
              canvas.toBlob((b) => r(b), 'image/jpeg', quality)
            );
            if (blob && blob.size <= targetMaxBytes) {
              resolve(blob);
              return;
            }
          }
          resolve(null);
        };
        img.onerror = () => resolve(null);
        img.src = dataUrl;
      });

    for (const item of uploadable) {
      updateBatchItem(item.localId, { status: 'uploading', error: undefined });
      try {
        const metaHeader = encodeUtf8Base64({
          fileName: item.file.name,
          title: item.title.trim() || item.file.name,
          category: item.category.trim() || 'Landscapes',
          tags: item.tagsInput
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
          artist: item.artist.trim(),
          description: item.description.trim(),
        });

        const inferContentType = (file: File) => {
          if (file.type && /^image\/(png|jpeg|webp|avif)$/i.test(file.type)) {
            return file.type;
          }
          const lower = file.name.toLowerCase();
          if (lower.endsWith('.png')) return 'image/png';
          if (lower.endsWith('.webp')) return 'image/webp';
          if (lower.endsWith('.avif')) return 'image/avif';
          return 'image/jpeg';
        };

        let res = await fetch('/api/admin/upload', {
          method: 'POST',
          headers: {
            'Content-Type': inferContentType(item.file),
            'X-Upload-Meta': metaHeader,
            Authorization: `Bearer ${adminToken}`,
          },
          body: item.file,
        });

        if (res.status === 413) {
          const optimized = await compressToUnderLimit(item.previewDataUrl, 3.8 * 1024 * 1024);
          if (optimized) {
            res = await fetch('/api/admin/upload', {
              method: 'POST',
              headers: {
                'Content-Type': 'image/jpeg',
                'X-Upload-Meta': metaHeader,
                Authorization: `Bearer ${adminToken}`,
              },
              body: optimized,
            });
          }
        }

        const rawText = await res.text();
        let data: {
          path?: string;
          message?: string;
          error?: string;
        } = {};
        if (rawText.trim().startsWith('{')) {
          try {
            data = JSON.parse(rawText) as {
              path?: string;
              message?: string;
              error?: string;
            };
          } catch {
            // Non-JSON response body
          }
        }

        if (!res.ok) {
          if (res.status === 401) {
            unauthorized = true;
            onTokenChange(null);
            updateBatchItem(item.localId, {
              status: 'error',
              error: 'Session expired. Please sign in again.',
            });
            failCount += 1;
            break;
          }
          if (res.status === 413) {
            updateBatchItem(item.localId, {
              status: 'error',
              error: 'File exceeds the 4.5 MB hosted upload limit (HTTP 413).',
            });
            failCount += 1;
            continue;
          }
          updateBatchItem(item.localId, {
            status: 'error',
            error: data.error || `Upload failed (HTTP ${res.status}).`,
          });
          failCount += 1;
        } else {
          updateBatchItem(item.localId, {
            status: 'done',
            savedPath: data.path,
            error: undefined,
          });
          successCount += 1;
        }
      } catch (err) {
        updateBatchItem(item.localId, {
          status: 'error',
          error:
            err instanceof Error && err.message
              ? `Upload error: ${err.message}`
              : 'Network error during upload.',
        });
        failCount += 1;
      }
    }

    setUploadingBatch(false);

    if (successCount > 0) {
      await onRefreshWallpapers();
      setUploadSummaryMsg(
        `Uploaded ${successCount} wallpaper${successCount === 1 ? '' : 's'} to src/wallpapers/.`
      );
    }
    if (failCount > 0 && !unauthorized) {
      setUploadSummaryErr(
        `${failCount} file${failCount === 1 ? '' : 's'} failed. Edit details and retry below.`
      );
    }
  };

  const startEditing = (wallpaper: Wallpaper) => {
    if (!wallpaper.repoPath || wallpaper.sourceType !== 'local-repo') return;
    setEditErr(null);
    setManageMsg(null);
    setEditingId(wallpaper.id);
    setEditDraft({
      repoPath: wallpaper.repoPath,
      title: wallpaper.title,
      category: wallpaper.category,
      tagsInput: wallpaper.tags.join(', '),
      artist: wallpaper.artist === 'Wall.7vn' ? '' : wallpaper.artist,
      description: wallpaper.description ?? '',
    });
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditDraft(null);
    setEditErr(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || !editDraft) return;
    if (!editDraft.title.trim()) {
      setEditErr('Title cannot be empty.');
      return;
    }

    setSavingEdit(true);
    setEditErr(null);
    setManageMsg(null);

    try {
      const res = await fetch('/api/admin/wallpaper', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          repoPath: editDraft.repoPath,
          title: editDraft.title.trim(),
          category: editDraft.category.trim() || 'Landscapes',
          tags: editDraft.tagsInput
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
          artist: editDraft.artist.trim(),
          description: editDraft.description.trim(),
        }),
      });

      const rawText = await res.text();
      let data: { message?: string; error?: string } = {};
      if (rawText.trim().startsWith('{')) {
        try {
          data = JSON.parse(rawText) as { message?: string; error?: string };
        } catch {
          // Non-JSON response
        }
      }
      if (!res.ok) {
        if (res.status === 401) onTokenChange(null);
        setEditErr(data.error || `Failed to update wallpaper (HTTP ${res.status}).`);
        return;
      }

      setEditingId(null);
      setEditDraft(null);
      setManageMsg(data.message || 'Wallpaper info updated.');
      await onRefreshWallpapers();
    } catch {
      setEditErr('Network error while saving changes.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (wallpaper: Wallpaper) => {
    if (!adminToken || !wallpaper.repoPath || wallpaper.sourceType !== 'local-repo') return;
    setDeletingId(wallpaper.id);
    setManageMsg(null);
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
        if (editingId === wallpaper.id) cancelEditing();
        setManageMsg(`Removed ${wallpaper.title}.`);
        await onRefreshWallpapers();
      } else if (res.status === 401) {
        onTokenChange(null);
      }
    } finally {
      setDeletingId(null);
    }
  };

  const updateSubmissionDraft = (
    id: string,
    patch: Partial<{
      title: string;
      category: string;
      tagsInput: string;
      artist: string;
      description: string;
    }>
  ) => {
    setSubmissionEdits((prev) => {
      const current = prev[id] ?? {
        title: '',
        category: 'Landscapes',
        tagsInput: '',
        artist: '',
        description: '',
      };
      return {
        ...prev,
        [id]: { ...current, ...patch },
      };
    });
  };

  const handleApproveSubmission = async (sub: PendingSubmission) => {
    if (!adminToken) return;
    const draft = submissionEdits[sub.id];
    setProcessingSubmissionId(sub.id);
    setSubmissionErr(null);
    setSubmissionMsg(null);

    try {
      const res = await fetch(
        `/api/admin/submissions/${encodeURIComponent(sub.id)}/approve`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({
            title: draft?.title.trim() || sub.title,
            category: draft?.category.trim() || sub.category,
            tags: (draft?.tagsInput ?? sub.tags.join(', '))
              .split(',')
              .map((t) => t.trim())
              .filter(Boolean),
            artist: draft?.artist.trim() ?? sub.artist ?? '',
            description: draft?.description.trim() ?? sub.description ?? '',
          }),
        }
      );

      const rawText = await res.text();
      let data: { message?: string; error?: string } = {};
      if (rawText.trim().startsWith('{')) {
        try {
          data = JSON.parse(rawText) as { message?: string; error?: string };
        } catch {
          // Non-JSON response
        }
      }
      if (!res.ok) {
        if (res.status === 401) onTokenChange(null);
        setSubmissionErr(data.error || `Could not approve submission (HTTP ${res.status}).`);
        return;
      }

      setSubmissions((prev) => prev.filter((item) => item.id !== sub.id));
      setSubmissionMsg(data.message || `Verified and published "${sub.title}".`);
      await onRefreshWallpapers();
    } catch {
      setSubmissionErr('Network error while approving submission.');
    } finally {
      setProcessingSubmissionId(null);
    }
  };

  const handleRejectSubmission = async (sub: PendingSubmission) => {
    if (!adminToken) return;
    setProcessingSubmissionId(sub.id);
    setSubmissionErr(null);
    setSubmissionMsg(null);

    try {
      const res = await fetch(`/api/admin/submissions/${encodeURIComponent(sub.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) {
        if (res.status === 401) onTokenChange(null);
        setSubmissionErr('Could not remove submission.');
        return;
      }
      setSubmissions((prev) => prev.filter((item) => item.id !== sub.id));
      setSubmissionMsg(`Rejected and removed "${sub.title}".`);
    } catch {
      setSubmissionErr('Network error while rejecting submission.');
    } finally {
      setProcessingSubmissionId(null);
    }
  };

  const localWallpapers = wallpapers.filter((w) => w.sourceType === 'local-repo');
  const pendingCount = batchQueue.filter(
    (item) => item.status === 'pending' || item.status === 'error'
  ).length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Admin wallpaper upload and folder manager"
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/80 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 shadow-2xl p-6 md:p-8"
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
                Single or batch upload to <code className="font-mono">src/wallpapers/</code>, edit uploaded items, or sync a public GitHub folder.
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
                  ? 'Enter your admin password to upload, edit, or manage wallpapers.'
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
            {/* Step 0: Pending Community Submissions Verification Queue */}
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/40 p-4 md:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">
                    Pending User Submissions ({submissions.length})
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => void loadSubmissions()}
                  disabled={loadingSubmissions}
                  className="min-h-[34px] px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingSubmissions ? 'animate-spin' : ''}`} />
                  <span>Refresh Queue</span>
                </button>
              </div>

              {submissionErr && (
                <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                  {submissionErr}
                </p>
              )}
              {submissionMsg && (
                <p className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                  <Check className="w-4 h-4 shrink-0" />
                  <span>{submissionMsg}</span>
                </p>
              )}

              {submissions.length === 0 ? (
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  No PNG or JPEG community submissions waiting for verification right now.
                </p>
              ) : (
                <div className="space-y-3">
                  {submissions.map((sub) => {
                    const draft = submissionEdits[sub.id] ?? {
                      title: sub.title,
                      category: sub.category,
                      tagsInput: sub.tags.join(', '),
                      artist: sub.artist ?? '',
                      description: sub.description ?? '',
                    };
                    const isBusy = processingSubmissionId === sub.id;

                    return (
                      <div
                        key={sub.id}
                        className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-4 space-y-3"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-zinc-100 dark:border-zinc-800/80">
                          <div className="flex items-center gap-3 min-w-0">
                            <SubmissionThumb
                              submissionId={sub.id}
                              adminToken={adminToken}
                              alt={sub.title}
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                                {sub.fileName}
                              </p>
                              <p className="mt-0.5 text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                                {sub.ext.toUpperCase()}
                                {sub.width && sub.height ? ` · ${sub.width} × ${sub.height}` : ''}
                                {` · ${formatFileSize(sub.sizeBytes)}`}
                              </p>
                              <p className="mt-0.5 text-[11px] text-zinc-400 dark:text-zinc-500">
                                Submitted {new Date(sub.submittedAt).toLocaleString()}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => void handleApproveSubmission(sub)}
                              disabled={isBusy}
                              className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>{isBusy ? 'Publishing…' : 'Verify & Publish'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleRejectSubmission(sub)}
                              disabled={isBusy}
                              className="min-h-[36px] px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Reject</span>
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                              Title
                            </label>
                            <input
                              type="text"
                              disabled={isBusy}
                              value={draft.title}
                              onChange={(e) =>
                                updateSubmissionDraft(sub.id, { title: e.target.value })
                              }
                              className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-900 dark:text-zinc-100"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                              Category Folder
                            </label>
                            <input
                              type="text"
                              disabled={isBusy}
                              value={draft.category}
                              onChange={(e) =>
                                updateSubmissionDraft(sub.id, { category: e.target.value })
                              }
                              className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-900 dark:text-zinc-100"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                              Tags (comma-separated)
                            </label>
                            <input
                              type="text"
                              disabled={isBusy}
                              value={draft.tagsInput}
                              onChange={(e) =>
                                updateSubmissionDraft(sub.id, { tagsInput: e.target.value })
                              }
                              className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-900 dark:text-zinc-100"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                              Artist / Credit
                            </label>
                            <input
                              type="text"
                              disabled={isBusy}
                              value={draft.artist}
                              onChange={(e) =>
                                updateSubmissionDraft(sub.id, { artist: e.target.value })
                              }
                              placeholder="Wall.7vn"
                              className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-900 dark:text-zinc-100"
                            />
                          </div>

                          <div className="sm:col-span-2">
                            <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                              Description
                            </label>
                            <input
                              type="text"
                              disabled={isBusy}
                              value={draft.description}
                              onChange={(e) =>
                                updateSubmissionDraft(sub.id, { description: e.target.value })
                              }
                              className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-900 dark:text-zinc-100"
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {categorySuggestions.map((cat) => (
                            <button
                              key={cat}
                              type="button"
                              onClick={() => updateSubmissionDraft(sub.id, { category: cat })}
                              className={`px-2 py-0.5 rounded border text-[11px] transition-colors cursor-pointer ${
                                draft.category.toLowerCase() === cat.toLowerCase()
                                  ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                                  : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:border-zinc-400'
                              }`}
                            >
                              {cat}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Step 1: Single & Batch Upload to src/wallpapers/<Category>/ */}
            <form onSubmit={handleBatchUploadSubmit} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">
                    Upload PC Wallpapers (Single or Batch)
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    Select multiple images at once and customize each file&apos;s title, category, tags, artist, or description individually.
                  </p>
                </div>
                {batchQueue.length > 0 && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploadingBatch}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Files</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setBatchQueue([])}
                      disabled={uploadingBatch}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer disabled:opacity-50"
                    >
                      Clear Queue
                    </button>
                  </div>
                )}
              </div>

              <label
                htmlFor="wallpaper-file-input"
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                className={`block rounded-xl border border-dashed p-5 text-center cursor-pointer transition-colors ${
                  isDragging
                    ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/20'
                    : 'border-zinc-300 dark:border-zinc-700 hover:border-blue-600 dark:hover:border-blue-500 bg-zinc-50 dark:bg-zinc-900/50'
                }`}
              >
                <div className="py-2">
                  <Upload className="w-5 h-5 mx-auto text-zinc-400" />
                  <p className="mt-2 text-sm font-medium text-zinc-800 dark:text-zinc-200">
                    Drop PC wallpapers here or click to select one or multiple files
                  </p>
                  <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                    PNG, JPEG, WEBP, or AVIF up to 15 MB per file
                  </p>
                </div>
                <input
                  ref={fileInputRef}
                  id="wallpaper-file-input"
                  type="file"
                  multiple
                  accept="image/png,image/jpeg,image/webp,image/avif"
                  onChange={handleFileInputChange}
                  className="sr-only"
                />
              </label>

              {/* Batch quick-fill bar when 2+ pending files exist */}
              {pendingCount > 1 && (
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 p-3.5 space-y-2.5">
                  <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    Batch Quick-Apply ({pendingCount} pending files)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={batchCategoryHelper}
                        onChange={(e) => setBatchCategoryHelper(e.target.value)}
                        placeholder="Category folder"
                        aria-label="Batch category folder"
                        className="flex-1 min-h-[36px] px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs text-zinc-900 dark:text-zinc-100"
                      />
                      <button
                        type="button"
                        onClick={() => applyCategoryToPending(batchCategoryHelper)}
                        className="min-h-[36px] px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap cursor-pointer"
                      >
                        Set Category All
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={batchTagsHelper}
                        onChange={(e) => setBatchTagsHelper(e.target.value)}
                        placeholder="4k, dark, oled"
                        aria-label="Batch tags to append"
                        className="flex-1 min-h-[36px] px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs text-zinc-900 dark:text-zinc-100"
                      />
                      <button
                        type="button"
                        onClick={appendTagsToPending}
                        className="min-h-[36px] px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap cursor-pointer"
                      >
                        Add Tags All
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Individual editable cards for each file in batch */}
              {batchQueue.length > 0 && (
                <div className="space-y-3">
                  {batchQueue.map((item, idx) => {
                    const isLocked = item.status === 'uploading' || item.status === 'done';
                    return (
                      <div
                        key={item.localId}
                        className={`rounded-xl border p-4 transition-colors ${
                          item.status === 'done'
                            ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20'
                            : item.status === 'error'
                              ? 'border-red-300 dark:border-red-800 bg-red-50/30 dark:bg-red-950/20'
                              : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-zinc-100 dark:border-zinc-800/80">
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={item.previewDataUrl}
                              alt={item.title || item.file.name}
                              className="w-24 aspect-video object-cover rounded-lg border border-zinc-200 dark:border-zinc-800 shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                                #{idx + 1} · {item.file.name}
                              </p>
                              <p className="mt-0.5 text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                                {item.detectedDims || 'Detecting size'} · {formatFileSize(item.file.size)} ·{' '}
                                <span className="text-zinc-700 dark:text-zinc-300">
                                  src/wallpapers/{item.category.trim() || 'Landscapes'}/
                                </span>
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {item.status === 'done' && (
                              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                                <Check className="w-3.5 h-3.5" />
                                <span>Uploaded</span>
                              </span>
                            )}
                            {item.status === 'uploading' && (
                              <span className="text-xs font-medium text-blue-600 dark:text-blue-400">
                                Uploading…
                              </span>
                            )}
                            {item.status !== 'uploading' && (
                              <button
                                type="button"
                                onClick={() => removeBatchItem(item.localId)}
                                aria-label={`Remove ${item.file.name} from upload queue`}
                                className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg border border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                              Title
                            </label>
                            <input
                              type="text"
                              required
                              disabled={isLocked}
                              value={item.title}
                              onChange={(e) =>
                                updateBatchItem(item.localId, { title: e.target.value })
                              }
                              placeholder="Dolomites Blue Hour"
                              className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-900 dark:text-zinc-100 disabled:opacity-60"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                              Category Folder
                            </label>
                            <input
                              type="text"
                              required
                              disabled={isLocked}
                              value={item.category}
                              onChange={(e) =>
                                updateBatchItem(item.localId, { category: e.target.value })
                              }
                              placeholder="Landscapes"
                              className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-900 dark:text-zinc-100 disabled:opacity-60"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                              Tags (comma-separated)
                            </label>
                            <input
                              type="text"
                              disabled={isLocked}
                              value={item.tagsInput}
                              onChange={(e) =>
                                updateBatchItem(item.localId, { tagsInput: e.target.value })
                              }
                              placeholder="alpine, mist, 4k"
                              className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-900 dark:text-zinc-100 disabled:opacity-60"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                              Artist / Credit (optional)
                            </label>
                            <input
                              type="text"
                              disabled={isLocked}
                              value={item.artist}
                              onChange={(e) =>
                                updateBatchItem(item.localId, { artist: e.target.value })
                              }
                              placeholder="Wall.7vn"
                              className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-900 dark:text-zinc-100 disabled:opacity-60"
                            />
                          </div>

                          <div className="sm:col-span-2">
                            <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                              Description (optional)
                            </label>
                            <input
                              type="text"
                              disabled={isLocked}
                              value={item.description}
                              onChange={(e) =>
                                updateBatchItem(item.localId, { description: e.target.value })
                              }
                              placeholder="Short note about lighting, camera, or mood"
                              className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-900 dark:text-zinc-100 disabled:opacity-60"
                            />
                          </div>
                        </div>

                        {!isLocked && (
                          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                            {categorySuggestions.map((cat) => (
                              <button
                                key={cat}
                                type="button"
                                onClick={() =>
                                  updateBatchItem(item.localId, { category: cat })
                                }
                                className={`px-2 py-0.5 rounded border text-[11px] transition-colors cursor-pointer ${
                                  item.category.toLowerCase() === cat.toLowerCase()
                                    ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                                    : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:border-zinc-400'
                                }`}
                              >
                                {cat}
                              </button>
                            ))}
                          </div>
                        )}

                        {item.error && (
                          <p role="alert" className="mt-2 text-xs text-red-600 dark:text-red-400">
                            {item.error}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {uploadSummaryErr && (
                <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                  {uploadSummaryErr}
                </p>
              )}
              {uploadSummaryMsg && (
                <p className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                  <Check className="w-4 h-4 shrink-0" />
                  <span>{uploadSummaryMsg}</span>
                </p>
              )}

              {pendingCount > 0 && (
                <button
                  type="submit"
                  disabled={uploadingBatch}
                  className="min-h-[44px] px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                >
                  <Upload className="w-4 h-4" />
                  <span>
                    {uploadingBatch
                      ? 'Uploading…'
                      : pendingCount === 1
                        ? 'Upload Wallpaper'
                        : `Upload All (${pendingCount})`}
                  </span>
                </button>
              )}
            </form>

            {/* Step 2: Manage & Edit Previously Uploaded Wallpapers */}
            {localWallpapers.length > 0 && (
              <div className="pt-6 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">
                    Uploaded in src/wallpapers/ ({localWallpapers.length})
                  </h3>
                  {manageMsg && (
                    <span className="text-xs text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                      <Check className="w-3.5 h-3.5" />
                      <span>{manageMsg}</span>
                    </span>
                  )}
                </div>

                <div className="divide-y divide-zinc-200 dark:divide-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden">
                  {localWallpapers.map((item) => {
                    const isEditing = editingId === item.id && editDraft !== null;
                    const count = item.downloadCount ?? 0;

                    return (
                      <div
                        key={item.id}
                        className="p-3.5 bg-white dark:bg-zinc-950"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={item.imageUrl}
                              alt={item.title}
                              referrerPolicy="no-referrer"
                              className="w-20 aspect-video object-cover rounded border border-zinc-200 dark:border-zinc-800 shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                                {item.title}
                              </p>
                              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                                {item.category} · {item.tags.join(', ')} ·{' '}
                                <span className="font-mono tabular-nums">
                                  {count.toLocaleString()} {count === 1 ? 'download' : 'downloads'}
                                </span>
                              </p>
                              <p className="text-[11px] font-mono text-zinc-400 dark:text-zinc-500 truncate">
                                src/wallpapers/{item.repoPath}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => (isEditing ? cancelEditing() : startEditing(item))}
                              aria-label={isEditing ? `Cancel editing ${item.title}` : `Edit ${item.title}`}
                              className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900 inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              <span>{isEditing ? 'Close' : 'Edit'}</span>
                            </button>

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
                        </div>

                        {isEditing && editDraft && (
                          <form
                            onSubmit={handleSaveEdit}
                            className="mt-3.5 pt-3.5 border-t border-zinc-200 dark:border-zinc-800 space-y-3"
                          >
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                              <div>
                                <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                                  Title
                                </label>
                                <input
                                  type="text"
                                  required
                                  value={editDraft.title}
                                  onChange={(e) =>
                                    setEditDraft({ ...editDraft, title: e.target.value })
                                  }
                                  className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-900 dark:text-zinc-100"
                                />
                              </div>

                              <div>
                                <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                                  Category Folder
                                </label>
                                <input
                                  type="text"
                                  required
                                  value={editDraft.category}
                                  onChange={(e) =>
                                    setEditDraft({ ...editDraft, category: e.target.value })
                                  }
                                  className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-900 dark:text-zinc-100"
                                />
                              </div>

                              <div>
                                <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                                  Tags (comma-separated)
                                </label>
                                <input
                                  type="text"
                                  value={editDraft.tagsInput}
                                  onChange={(e) =>
                                    setEditDraft({ ...editDraft, tagsInput: e.target.value })
                                  }
                                  className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-900 dark:text-zinc-100"
                                />
                              </div>

                              <div>
                                <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                                  Artist / Credit
                                </label>
                                <input
                                  type="text"
                                  value={editDraft.artist}
                                  onChange={(e) =>
                                    setEditDraft({ ...editDraft, artist: e.target.value })
                                  }
                                  placeholder="Wall.7vn"
                                  className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-900 dark:text-zinc-100"
                                />
                              </div>

                              <div className="sm:col-span-2">
                                <label className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                                  Description
                                </label>
                                <input
                                  type="text"
                                  value={editDraft.description}
                                  onChange={(e) =>
                                    setEditDraft({ ...editDraft, description: e.target.value })
                                  }
                                  placeholder="Short note about this wallpaper"
                                  className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-900 dark:text-zinc-100"
                                />
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              {categorySuggestions.map((cat) => (
                                <button
                                  key={cat}
                                  type="button"
                                  onClick={() => setEditDraft({ ...editDraft, category: cat })}
                                  className={`px-2 py-0.5 rounded border text-[11px] transition-colors cursor-pointer ${
                                    editDraft.category.toLowerCase() === cat.toLowerCase()
                                      ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                                      : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:border-zinc-400'
                                  }`}
                                >
                                  {cat}
                                </button>
                              ))}
                            </div>

                            {editErr && (
                              <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                                {editErr}
                              </p>
                            )}

                            <div className="flex items-center gap-2">
                              <button
                                type="submit"
                                disabled={savingEdit}
                                className="min-h-[36px] px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>{savingEdit ? 'Saving…' : 'Save Changes'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={cancelEditing}
                                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Step 3: Optional Public GitHub Folder Sync */}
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
          </div>
        )}
      </div>
    </div>
  );
}
