import { useRef, useState } from 'react';
import { Check, ImagePlus, Upload, X } from 'lucide-react';
import { formatFileSize } from '../utils/wallpaperSource';

interface SubmitWallpaperSectionProps {
  existingCategories: string[];
}

const DEFAULT_CATEGORIES = [
  'Landscapes',
  'Architecture',
  'Abstract',
  'Minimal',
  'Gaming',
  'Monochrome',
];

const MAX_FILE_BYTES = 15 * 1024 * 1024;

function cleanDefaultTitle(fileName: string): string {
  const withoutExt = fileName.replace(/\.[^.]+$/, '').split('__')[0];
  return (
    withoutExt
      .replace(/[-_]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/\b\w/g, (c) => c.toUpperCase()) || ''
  );
}

export function SubmitWallpaperSection({
  existingCategories,
}: SubmitWallpaperSectionProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Landscapes');
  const [tagsInput, setTagsInput] = useState('');
  const [artist, setArtist] = useState('');
  const [description, setDescription] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);

  const categorySuggestions = Array.from(
    new Set([
      ...existingCategories.filter((c) => c !== 'All'),
      ...DEFAULT_CATEGORIES,
    ])
  ).slice(0, 8);

  const resetFile = () => {
    setSelectedFile(null);
    setPreviewDataUrl(null);
    setDimensions(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleFileSelected = (file: File) => {
    setSubmitError(null);
    setSubmitSuccess(null);

    const isPngOrJpeg =
      file.type === 'image/png' ||
      file.type === 'image/jpeg' ||
      /\.(png|jpe?g)$/i.test(file.name);

    if (!isPngOrJpeg) {
      setSubmitError('Only PNG (.png) and JPEG (.jpg / .jpeg) files are supported.');
      return;
    }

    if (file.size > MAX_FILE_BYTES) {
      setSubmitError('Image exceeds the 15 MB size limit.');
      return;
    }

    setSelectedFile(file);
    if (!title.trim()) {
      setTitle(cleanDefaultTitle(file.name));
    }

    const reader = new FileReader();
    reader.onerror = () => setSubmitError('Could not read the selected image.');
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : null;
      if (!result) {
        setSubmitError('Invalid image data.');
        return;
      }
      setPreviewDataUrl(result);
      const img = new Image();
      img.onload = () => {
        setDimensions({ width: img.naturalWidth, height: img.naturalHeight });
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFileSelected(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleFileSelected(file);
  };

  const encodeUtf8Base64 = (obj: Record<string, unknown>): string => {
    const json = JSON.stringify(obj);
    const bytes = new TextEncoder().encode(json);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  };

  const compressToUnderLimit = async (
    dataUrl: string,
    targetMaxBytes: number
  ): Promise<{ blob: Blob; width: number; height: number } | null> => {
    return new Promise((resolve) => {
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
            resolve({ blob, width, height });
            return;
          }
        }
        resolve(null);
      };
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile || !previewDataUrl) {
      setSubmitError('Please attach a PNG or JPEG PC wallpaper first.');
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    setSubmitSuccess(null);

    const postBinary = async (
      payload: Blob,
      contentType: string,
      fileName: string,
      width?: number,
      height?: number
    ) => {
      const metaHeader = encodeUtf8Base64({
        fileName,
        title: title.trim() || cleanDefaultTitle(selectedFile.name),
        category: category.trim() || 'Landscapes',
        tags: tagsInput
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        artist: artist.trim(),
        description: description.trim(),
        width,
        height,
      });

      return fetch('/api/submissions', {
        method: 'POST',
        headers: {
          'Content-Type': contentType,
          'X-Submission-Meta': metaHeader,
        },
        body: payload,
      });
    };

    try {
      const initialType =
        selectedFile.type === 'image/png' || /\.png$/i.test(selectedFile.name)
          ? 'image/png'
          : 'image/jpeg';

      let res = await postBinary(
        selectedFile,
        initialType,
        selectedFile.name,
        dimensions?.width,
        dimensions?.height
      );

      // If hosting enforces a ~4.5 MB request cap (HTTP 413), optimize once to fit under 3.8 MB
      if (res.status === 413) {
        const optimized = await compressToUnderLimit(previewDataUrl, 3.8 * 1024 * 1024);
        if (optimized) {
          const jpgName = selectedFile.name.replace(/\.[^.]+$/, '') + '.jpg';
          res = await postBinary(
            optimized.blob,
            'image/jpeg',
            jpgName,
            optimized.width,
            optimized.height
          );
        }
      }

      const rawText = await res.text();
      let data: { message?: string; error?: string } = {};
      if (rawText.trim().startsWith('{')) {
        try {
          data = JSON.parse(rawText) as { message?: string; error?: string };
        } catch {
          // Ignore non-JSON error body
        }
      }

      if (!res.ok) {
        if (res.status === 413) {
          setSubmitError('Image is too large for the server upload limit (max ~4 MB on hosted plans).');
          return;
        }
        setSubmitError(data.error || `Upload failed (HTTP ${res.status}). Please try again.`);
        return;
      }

      setSubmitSuccess(
        data.message || 'Submitted for review. Your wallpaper will appear once verified.'
      );
      resetFile();
      setTitle('');
      setTagsInput('');
      setArtist('');
      setDescription('');
    } catch (err) {
      setSubmitError(
        err instanceof Error && err.message
          ? `Could not reach upload service (${err.message}).`
          : 'Could not reach upload service. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const isPortraitWarning =
    dimensions !== null && dimensions.height > dimensions.width;

  return (
    <section
      id="submit"
      aria-labelledby="submit-wallpaper-heading"
      className="max-w-7xl mx-auto px-6 py-4"
    >
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 p-6 md:p-8 lg:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10">
        {/* Left Editorial Column */}
        <div className="lg:col-span-5 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 tracking-wide">
              Community Contribution
            </p>
            <h2
              id="submit-wallpaper-heading"
              className="mt-2 font-serif text-2xl md:text-3xl font-medium tracking-tight text-zinc-950 dark:text-white"
            >
              Submit a PC wallpaper
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              Have a crisp widescreen or ultrawide desktop wallpaper to share? Upload your PNG or JPEG file below. Every submission goes through verification before being published to the gallery.
            </p>
          </div>

          <dl className="mt-6 pt-6 border-t border-zinc-200 dark:border-zinc-800 grid grid-cols-2 gap-4 text-xs">
            <div>
              <dt className="text-zinc-500 dark:text-zinc-400">Accepted Formats</dt>
              <dd className="mt-1 font-mono font-medium text-zinc-900 dark:text-zinc-100">
                PNG, JPEG
              </dd>
            </div>
            <div>
              <dt className="text-zinc-500 dark:text-zinc-400">Target Aspect</dt>
              <dd className="mt-1 font-mono font-medium text-zinc-900 dark:text-zinc-100">
                16:9 / 21:9 PC
              </dd>
            </div>
            <div>
              <dt className="text-zinc-500 dark:text-zinc-400">Max File Size</dt>
              <dd className="mt-1 font-mono font-medium text-zinc-900 dark:text-zinc-100">
                15 MB
              </dd>
            </div>
            <div>
              <dt className="text-zinc-500 dark:text-zinc-400">Publishing</dt>
              <dd className="mt-1 font-medium text-zinc-900 dark:text-zinc-100">
                Verified before live
              </dd>
            </div>
          </dl>
        </div>

        {/* Right Form Column */}
        <form onSubmit={handleSubmit} className="lg:col-span-7 space-y-4">
          <label
            htmlFor="community-wallpaper-file"
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`block rounded-xl border border-dashed p-5 text-center cursor-pointer transition-colors ${
              isDragging
                ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/20'
                : 'border-zinc-300 dark:border-zinc-700 hover:border-blue-600 dark:hover:border-blue-500 bg-zinc-50 dark:bg-zinc-950/60'
            }`}
          >
            {previewDataUrl && selectedFile ? (
              <div className="flex flex-col sm:flex-row items-center gap-4 text-left">
                <img
                  src={previewDataUrl}
                  alt="Wallpaper submission preview"
                  className="w-36 aspect-video object-cover rounded-lg border border-zinc-200 dark:border-zinc-800 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                    {selectedFile.name}
                  </p>
                  <p className="mt-1 text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                    {dimensions
                      ? `${dimensions.width} × ${dimensions.height}`
                      : 'Reading dimensions'}{' '}
                    · {formatFileSize(selectedFile.size)}
                  </p>
                  {isPortraitWarning && (
                    <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">
                      This image looks taller than wide. Wall.7vn features horizontal PC displays.
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    resetFile();
                  }}
                  aria-label="Remove selected image"
                  className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-950 dark:hover:text-white shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="py-3">
                <ImagePlus className="w-5 h-5 mx-auto text-zinc-400" />
                <p className="mt-2 text-sm font-medium text-zinc-800 dark:text-zinc-200">
                  Drop a PNG or JPEG wallpaper here, or click to browse
                </p>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  Desktop resolutions (1920×1080, 2560×1440, 3840×2160, 3440×1440)
                </p>
              </div>
            )}
            <input
              ref={fileInputRef}
              id="community-wallpaper-file"
              type="file"
              accept="image/png,image/jpeg,.png,.jpg,.jpeg"
              onChange={handleFileInput}
              className="sr-only"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="submit-title"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
              >
                Wallpaper Title
              </label>
              <input
                id="submit-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Nordic Dusk Horizon"
                className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              />
            </div>

            <div>
              <label
                htmlFor="submit-category"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
              >
                Category
              </label>
              <input
                id="submit-category"
                type="text"
                required
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Landscapes"
                className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="submit-tags"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
              >
                Tags (comma-separated)
              </label>
              <input
                id="submit-tags"
                type="text"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="4k, dark, minimal"
                className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              />
            </div>

            <div>
              <label
                htmlFor="submit-artist"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
              >
                Creator Credit (optional)
              </label>
              <input
                id="submit-artist"
                type="text"
                value={artist}
                onChange={(e) => setArtist(e.target.value)}
                placeholder="Your name or handle"
                className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="submit-description"
              className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
            >
              Notes (optional)
            </label>
            <input
              id="submit-description"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Camera details, color palette, or monitor resolution notes"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-zinc-900 dark:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            />
          </div>

          {submitError && (
            <p role="alert" className="text-xs text-red-600 dark:text-red-400">
              {submitError}
            </p>
          )}
          {submitSuccess && (
            <p className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
              <Check className="w-4 h-4 shrink-0" />
              <span>{submitSuccess}</span>
            </p>
          )}

          <button
            type="submit"
            disabled={submitting || !selectedFile}
            className="min-h-[44px] px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 disabled:opacity-60"
          >
            <Upload className="w-4 h-4" />
            <span>{submitting ? 'Submitting…' : 'Submit for Review'}</span>
          </button>
        </form>
      </div>
    </section>
  );
}
