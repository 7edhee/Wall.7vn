import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  Loader2,
  Moon,
  RefreshCw,
  Search,
  Shuffle,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react';
import { AdminModal } from './components/AdminModal';
import { WallpaperArtwork } from './components/WallpaperArtwork';
import { WallpaperCard } from './components/WallpaperCard';
import { WallpaperLightbox } from './components/WallpaperLightbox';
import { Wallpaper, WallpaperOrientation } from './types/wallpaper';
import { getAllUniqueTags } from './utils/wallpaperSource';

type SortOption =
  | 'recent'
  | 'trending'
  | 'most-downloaded'
  | 'least-downloaded'
  | 'resolution'
  | 'title';

const SAVED_STORAGE_KEY = 'wall7vn_saved_wallpapers_v1';
const THEME_STORAGE_KEY = 'wall7vn_theme_v1';

interface WallpapersApiResponse {
  wallpapers: Wallpaper[];
  error?: string;
}

function isAdminRouteActive(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.location.pathname === '/admin' ||
    window.location.hash === '#admin'
  );
}

export default function App() {
  const [rawWallpapers, setRawWallpapers] = useState<Wallpaper[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Admin bearer token held strictly in memory (never in localStorage/sessionStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [isAdminOpen, setIsAdminOpen] = useState<boolean>(() => isAdminRouteActive());

  const [dimensionsMap, setDimensionsMap] = useState<
    Record<string, { width: number; height: number }>
  >({});

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [selectedOrientation, setSelectedOrientation] =
    useState<WallpaperOrientation>('all');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [showSavedOnly, setShowSavedOnly] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>('recent');
  const [activeWallpaperId, setActiveWallpaperId] = useState<string | null>(null);
  const [showAllTags, setShowAllTags] = useState(false);

  const [visibleCount, setVisibleCount] = useState<number>(6);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const isLoadingMoreRef = useRef<boolean>(false);
  const loadMoreTimerRef = useRef<number | null>(null);

  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
  });

  const [savedIds, setSavedIds] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(SAVED_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  const [downloadCounts, setDownloadCounts] = useState<Record<string, number>>({});
  const [trendingScores, setTrendingScores] = useState<Record<string, number>>({});

  useEffect(() => {
    const syncRoute = () => setIsAdminOpen(isAdminRouteActive());
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
  }, [isDark]);

  useEffect(() => {
    localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify(savedIds));
  }, [savedIds]);

  const loadWallpapers = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/wallpapers');
      const data = (await res.json()) as WallpapersApiResponse;
      const list = Array.isArray(data.wallpapers) ? data.wallpapers : [];
      setRawWallpapers(list);
      const countsFromServer: Record<string, number> = {};
      const scoresFromServer: Record<string, number> = {};
      for (const item of list) {
        countsFromServer[item.id] = item.downloadCount ?? 0;
        scoresFromServer[item.id] = item.trendingScore ?? 0;
      }
      setDownloadCounts(countsFromServer);
      setTrendingScores(scoresFromServer);
    } catch {
      setRawWallpapers([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWallpapers();
  }, [loadWallpapers]);

  const handleDimensionsDetected = useCallback(
    (id: string, width: number, height: number) => {
      setDimensionsMap((prev) => {
        const existing = prev[id];
        if (existing && existing.width === width && existing.height === height) {
          return prev;
        }
        return { ...prev, [id]: { width, height } };
      });
    },
    []
  );

  const allWallpapers = useMemo<Wallpaper[]>(() => {
    return rawWallpapers.map((item) => {
      const liveCount = downloadCounts[item.id] ?? item.downloadCount ?? 0;
      const liveScore = trendingScores[item.id] ?? item.trendingScore ?? 0;
      const dims = dimensionsMap[item.id];
      if (!dims || dims.width < 1000) {
        return {
          ...item,
          nativeResolution: item.nativeResolution || '1920 × 1080',
          downloadCount: liveCount,
          trendingScore: liveScore,
        };
      }
      const ratio = dims.width / dims.height;
      const isUltrawide = ratio >= 2.05;
      return {
        ...item,
        width: dims.width,
        height: dims.height,
        nativeResolution: `${dims.width} × ${dims.height}`,
        orientation: isUltrawide ? 'ultrawide' : 'widescreen',
        aspectRatio: isUltrawide ? '21:9' : '16:9',
        downloadCount: liveCount,
        trendingScore: liveScore,
      };
    });
  }, [rawWallpapers, dimensionsMap, downloadCounts, trendingScores]);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(allWallpapers.map((w) => w.category))).sort((a, b) =>
      a.localeCompare(b)
    );
    return ['All', ...unique];
  }, [allWallpapers]);

  const allTags = useMemo(() => getAllUniqueTags(allWallpapers), [allWallpapers]);
  const visibleTags = showAllTags ? allTags : allTags.slice(0, 12);

  const featuredWallpaper = useMemo(() => {
    if (allWallpapers.length === 0) return null;
    return (
      [...allWallpapers].sort((a, b) => {
        const trendDiff = (b.trendingScore ?? 0) - (a.trendingScore ?? 0);
        if (trendDiff !== 0) return trendDiff;
        return (b.uploadedAt ?? 0) - (a.uploadedAt ?? 0);
      })[0] ?? null
    );
  }, [allWallpapers]);

  const getDownloadCount = (wallpaper: Wallpaper) =>
    downloadCounts[wallpaper.id] ?? wallpaper.downloadCount ?? 0;

  const totalDownloads = useMemo(
    () => allWallpapers.reduce((sum, item) => sum + (downloadCounts[item.id] ?? item.downloadCount ?? 0), 0),
    [allWallpapers, downloadCounts]
  );

  const handleToggleSave = (id: string) => {
    setSavedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleDownloaded = (id: string) => {
    setDownloadCounts((prev) => ({
      ...prev,
      [id]: (prev[id] ?? 0) + 1,
    }));
    setTrendingScores((prev) => ({
      ...prev,
      [id]: (prev[id] ?? 0) + 5.15,
    }));
    void fetch('/api/wallpapers/download', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { id?: string; downloadCount?: number; trendingScore?: number } | null) => {
        if (data?.id && typeof data.downloadCount === 'number') {
          setDownloadCounts((prev) => ({
            ...prev,
            [data.id as string]: data.downloadCount as number,
          }));
        }
        if (data?.id && typeof data.trendingScore === 'number') {
          setTrendingScores((prev) => ({
            ...prev,
            [data.id as string]: data.trendingScore as number,
          }));
        }
      })
      .catch(() => {
        // Keep optimistic count if network fails
      });
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    setSelectedCategory('All');
    setSelectedOrientation('all');
    setSelectedTag(null);
    setShowSavedOnly(false);
  };

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    selectedCategory !== 'All' ||
    selectedOrientation !== 'all' ||
    selectedTag !== null ||
    showSavedOnly;

  // Reset visible count whenever filters or sort change
  useEffect(() => {
    if (loadMoreTimerRef.current !== null) {
      window.clearTimeout(loadMoreTimerRef.current);
      loadMoreTimerRef.current = null;
    }
    isLoadingMoreRef.current = false;
    setIsLoadingMore(false);
    setVisibleCount(6);
  }, [searchQuery, selectedCategory, selectedOrientation, selectedTag, showSavedOnly, sortBy]);

  const filteredWallpapers = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    const list = allWallpapers.filter((item) => {
      if (showSavedOnly && !savedIds.includes(item.id)) return false;
      if (selectedCategory !== 'All' && item.category !== selectedCategory) return false;
      if (selectedOrientation !== 'all' && item.orientation !== selectedOrientation) {
        return false;
      }
      if (selectedTag && !item.tags.includes(selectedTag)) return false;

      if (query) {
        const cleanQuery = query.startsWith('#') ? query.slice(1) : query;
        const searchable = [
          item.title,
          item.category,
          item.fileName,
          item.description ?? '',
          ...item.tags,
        ]
          .join(' ')
          .toLowerCase();
        if (!searchable.includes(cleanQuery)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'recent') {
        const diff = (b.uploadedAt ?? 0) - (a.uploadedAt ?? 0);
        return diff !== 0 ? diff : a.title.localeCompare(b.title);
      }
      if (sortBy === 'trending') {
        const scoreDiff =
          (trendingScores[b.id] ?? b.trendingScore ?? 0) -
          (trendingScores[a.id] ?? a.trendingScore ?? 0);
        if (scoreDiff !== 0) return scoreDiff;
        const countDiff = (b.downloadCount ?? 0) - (a.downloadCount ?? 0);
        return countDiff !== 0 ? countDiff : (b.uploadedAt ?? 0) - (a.uploadedAt ?? 0);
      }
      if (sortBy === 'most-downloaded') {
        const countDiff = (b.downloadCount ?? 0) - (a.downloadCount ?? 0);
        return countDiff !== 0 ? countDiff : (b.uploadedAt ?? 0) - (a.uploadedAt ?? 0);
      }
      if (sortBy === 'least-downloaded') {
        const countDiff = (a.downloadCount ?? 0) - (b.downloadCount ?? 0);
        return countDiff !== 0 ? countDiff : (b.uploadedAt ?? 0) - (b.uploadedAt ?? 0);
      }
      if (sortBy === 'resolution') {
        const resDiff = (b.width ?? 0) * (b.height ?? 0) - (a.width ?? 0) * (a.height ?? 0);
        return resDiff !== 0 ? resDiff : a.title.localeCompare(b.title);
      }
      return a.title.localeCompare(b.title);
    });
  }, [
    allWallpapers,
    searchQuery,
    selectedCategory,
    selectedOrientation,
    selectedTag,
    showSavedOnly,
    savedIds,
    sortBy,
    trendingScores,
  ]);

  const displayedWallpapers = useMemo(() => {
    return filteredWallpapers.slice(0, visibleCount);
  }, [filteredWallpapers, visibleCount]);

  const handleLoadMore = useCallback(() => {
    if (isLoadingMoreRef.current || visibleCount >= filteredWallpapers.length) return;
    isLoadingMoreRef.current = true;
    setIsLoadingMore(true);

    if (loadMoreTimerRef.current !== null) {
      window.clearTimeout(loadMoreTimerRef.current);
    }

    loadMoreTimerRef.current = window.setTimeout(() => {
      const randomIncrement = Math.floor(Math.random() * 5) + 6; // random between 6 and 10
      setVisibleCount((prev) => Math.min(filteredWallpapers.length, prev + randomIncrement));
      isLoadingMoreRef.current = false;
      setIsLoadingMore(false);
      loadMoreTimerRef.current = null;
    }, 350);
  }, [visibleCount, filteredWallpapers.length]);

  useEffect(() => {
    return () => {
      if (loadMoreTimerRef.current !== null) {
        window.clearTimeout(loadMoreTimerRef.current);
      }
    };
  }, []);

  // Debounced infinite scroll listener
  useEffect(() => {
    let debounceTimer: number | null = null;
    const onScroll = () => {
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        if (
          !isLoadingMoreRef.current &&
          window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 400
        ) {
          handleLoadMore();
        }
      }, 150);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
    };
  }, [handleLoadMore]);

  const activeWallpaper = useMemo(
    () => allWallpapers.find((w) => w.id === activeWallpaperId) ?? null,
    [allWallpapers, activeWallpaperId]
  );

  const scrollToArchive = () => {
    document.getElementById('archive')?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleHeaderNav = (preset: 'all' | 'widescreen' | 'ultrawide' | 'saved') => {
    if (preset === 'all') {
      handleResetFilters();
    } else if (preset === 'widescreen') {
      setShowSavedOnly(false);
      setSelectedOrientation('widescreen');
    } else if (preset === 'ultrawide') {
      setShowSavedOnly(false);
      setSelectedOrientation('ultrawide');
    } else if (preset === 'saved') {
      setSelectedOrientation('all');
      setSelectedCategory('All');
      setSelectedTag(null);
      setShowSavedOnly(true);
    }
    scrollToArchive();
  };

  const handleRandomPick = () => {
    const pool = filteredWallpapers.length > 0 ? filteredWallpapers : allWallpapers;
    if (pool.length === 0) return;
    const candidates =
      pool.length > 1 && activeWallpaper
        ? pool.filter((w) => w.id !== activeWallpaper.id)
        : pool;
    const pick = candidates[Math.floor(Math.random() * candidates.length)];
    if (pick) setActiveWallpaperId(pick.id);
  };

  const handleCloseAdmin = () => {
    setIsAdminOpen(false);
    if (window.location.pathname === '/admin' || window.location.hash === '#admin') {
      window.history.replaceState(null, '', '/');
    }
  };

  return (
    <div
      id="top"
      className="min-h-screen flex flex-col bg-[#FAFAF9] dark:bg-[#050505] text-zinc-900 dark:text-zinc-100 transition-colors duration-200"
    >
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#FAFAF9]/90 dark:bg-[#050505]/90 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              handleResetFilters();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="text-lg font-bold tracking-tight text-zinc-950 dark:text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
          >
            Wall.7vn
          </a>

          <nav
            aria-label="Primary archive navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-zinc-600 dark:text-zinc-400"
          >
            <button
              type="button"
              onClick={() => handleHeaderNav('all')}
              className={`hover:text-zinc-950 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                !showSavedOnly && selectedOrientation === 'all' && !hasActiveFilters
                  ? 'text-zinc-950 dark:text-white'
                  : ''
              }`}
            >
              All Works
            </button>
            <button
              type="button"
              onClick={() => handleHeaderNav('widescreen')}
              className={`hover:text-zinc-950 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedOrientation === 'widescreen'
                  ? 'text-zinc-950 dark:text-white underline'
                  : ''
              }`}
            >
              16:9 Widescreen
            </button>
            <button
              type="button"
              onClick={() => handleHeaderNav('ultrawide')}
              className={`hover:text-zinc-950 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedOrientation === 'ultrawide'
                  ? 'text-zinc-950 dark:text-white underline'
                  : ''
              }`}
            >
              21:9 Ultrawide
            </button>
            <button
              type="button"
              onClick={() => handleHeaderNav('saved')}
              className={`hover:text-zinc-950 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showSavedOnly ? 'text-blue-600 dark:text-blue-400 underline' : ''
              }`}
            >
              Saved ({savedIds.length})
            </button>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={handleRandomPick}
              disabled={allWallpapers.length === 0}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950 hover:bg-zinc-800 dark:hover:bg-white text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-40"
            >
              <Shuffle className="w-3.5 h-3.5" />
              <span>Random Pick</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Split-Screen Editorial Hero */}
        <section className="max-w-7xl mx-auto px-6 pt-10 pb-8 md:pt-14 md:pb-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            {/* Left Column: Typographic Anchor */}
            <div className="lg:col-span-5 flex flex-col justify-between py-2">
              <div>
                <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 tracking-wide">
                  Curated PC Wallpaper Archive · 16:9 &amp; 21:9 Displays
                </p>

                <h1 className="mt-4 font-serif text-[clamp(2.25rem,4vw,3.5rem)] leading-[1.08] font-medium tracking-tight text-zinc-950 dark:text-white [text-wrap:balance]">
                  Quiet PC wallpapers crafted for wide displays.
                </h1>

                <p className="mt-5 text-base leading-relaxed text-zinc-600 dark:text-zinc-400 max-w-md">
                  Browse desktop and ultrawide wallpapers organized by category, aspect ratio, and visual tags. Download original files directly or export scaled to your monitor resolution.
                </p>
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={scrollToArchive}
                  className="min-h-[44px] px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
                >
                  <span>Browse Gallery</span>
                  <ArrowUpRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => handleHeaderNav('saved')}
                  className="min-h-[44px] px-5 py-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-900 text-zinc-900 dark:text-zinc-100 text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  <Bookmark className="w-4 h-4" />
                  <span>Saved ({savedIds.length})</span>
                </button>
              </div>
            </div>

            {/* Right Column: Featured Wallpaper Frame */}
            <div className="lg:col-span-7 flex">
              {featuredWallpaper ? (
                <div className="relative w-full min-h-[300px] lg:h-full rounded-2xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-900 group">
                  <button
                    type="button"
                    onClick={() => setActiveWallpaperId(featuredWallpaper.id)}
                    className="block w-full h-full text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    aria-label={`Inspect featured edition: ${featuredWallpaper.title}`}
                  >
                    <WallpaperArtwork
                      wallpaper={featuredWallpaper}
                      onDimensionsDetected={handleDimensionsDetected}
                      className="w-full h-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.02]"
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
                  </button>

                  <div className="pointer-events-none absolute inset-x-0 bottom-0 p-6 md:p-7 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                    <div className="text-white">
                      <div className="flex items-center gap-2 text-xs text-white/80">
                        <span>Featured Edition</span>
                        <span aria-hidden="true">·</span>
                        <span>{featuredWallpaper.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {featuredWallpaper.nativeResolution}
                        </span>
                      </div>
                      <h2 className="mt-1.5 font-serif text-2xl font-medium tracking-tight">
                        {featuredWallpaper.title}
                      </h2>
                    </div>

                    <button
                      type="button"
                      onClick={() => setActiveWallpaperId(featuredWallpaper.id)}
                      className="pointer-events-auto min-h-[42px] px-4 py-2 rounded-lg bg-white text-zinc-950 hover:bg-zinc-100 text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                    >
                      <span>Inspect &amp; Download</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="w-full min-h-[280px] rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-8 flex flex-col justify-center items-start">
                  <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    Wall.7vn · Widescreen &amp; Ultrawide
                  </p>
                  <h2 className="mt-2 font-serif text-2xl font-medium tracking-tight text-zinc-950 dark:text-white">
                    {isLoading ? 'Loading collection...' : 'New editions arriving soon.'}
                  </h2>
                  <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400 max-w-md leading-relaxed">
                    High-resolution desktop wallpapers sorted by category and tags will appear here once published.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Full-Width Quantitative Summary Strip Below Hero Split */}
          <div className="mt-10 pt-6 border-t border-zinc-200 dark:border-zinc-800 grid grid-cols-2 md:grid-cols-4 gap-6">
            <div>
              <p className="font-mono tabular-nums text-xl font-semibold text-zinc-950 dark:text-white">
                {allWallpapers.length} Wallpapers
              </p>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                Widescreen &amp; ultrawide PC editions
              </p>
            </div>
            <div>
              <p className="font-mono tabular-nums text-xl font-semibold text-zinc-950 dark:text-white">
                {Math.max(0, categories.length - 1)} Categories
              </p>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                Curated visual collections
              </p>
            </div>
            <div>
              <p className="font-mono tabular-nums text-xl font-semibold text-zinc-950 dark:text-white">
                {allTags.length} Tags
              </p>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                Filterable mood &amp; style attributes
              </p>
            </div>
            <div>
              <p className="font-mono tabular-nums text-xl font-semibold text-zinc-950 dark:text-white">
                {totalDownloads.toLocaleString()} Downloads
              </p>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                Total PC editions downloaded
              </p>
            </div>
          </div>
        </section>

        {/* Archive Workspace */}
        <section
          id="archive"
          className="max-w-7xl mx-auto px-6 py-8 border-t border-zinc-200 dark:border-zinc-800"
        >
          {/* Row 1: Search, Ratio Filter, Sort, Refresh & Surface Toggle */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="relative flex-1 max-w-lg">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by title, category, or tag..."
                aria-label="Search wallpapers"
                className="w-full min-h-[44px] pl-10 pr-10 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search query"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div
                role="group"
                aria-label="Filter by PC monitor aspect ratio"
                className="inline-flex items-center gap-1 p-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800"
              >
                {(
                  [
                    { id: 'all', label: 'All Monitors' },
                    { id: 'widescreen', label: '16:9 Widescreen' },
                    { id: 'ultrawide', label: '21:9 Ultrawide' },
                  ] as { id: WallpaperOrientation; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSelectedOrientation(opt.id)}
                    className={`min-h-[34px] px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      selectedOrientation === opt.id
                        ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-sm'
                        : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="inline-flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-zinc-400 hidden sm:block" />
                <select
                  aria-label="Sort wallpapers"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  className="min-h-[42px] px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium text-zinc-800 dark:text-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  <option value="recent">Recent</option>
                  <option value="trending">Trending</option>
                  <option value="most-downloaded">Most Downloaded</option>
                  <option value="least-downloaded">Least Downloaded</option>
                  <option value="resolution">Highest Resolution</option>
                  <option value="title">Title A–Z</option>
                </select>
              </div>

              <button
                type="button"
                onClick={() => void loadWallpapers()}
                disabled={isLoading}
                aria-label="Refresh wallpapers"
                className="min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              </button>

              <button
                type="button"
                onClick={() => setIsDark((prev) => !prev)}
                aria-label={isDark ? 'Switch to light surface' : 'Switch to dark OLED surface'}
                className="min-h-[42px] px-3.5 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                <span>{isDark ? 'Light Surface' : 'Dark Surface'}</span>
              </button>
            </div>
          </div>

          {/* Quick Feed Modes: Recent, Trending, Most & Least Downloaded */}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mr-1 whitespace-nowrap">
              Order:
            </span>
            <div
              role="group"
              aria-label="Quick wallpaper ordering"
              className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800"
            >
              {(
                [
                  { id: 'recent', label: 'Recent' },
                  { id: 'trending', label: 'Trending' },
                  { id: 'most-downloaded', label: 'Most Downloaded' },
                  { id: 'least-downloaded', label: 'Least Downloaded' },
                ] as { id: SortOption; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSortBy(opt.id)}
                  aria-pressed={sortBy === opt.id}
                  className={`min-h-[34px] px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    sortBy === opt.id
                      ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-sm'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Row 2: Dynamic Categories */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-zinc-200 dark:border-zinc-800">
            <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Wallpaper categories">
              {categories.map((category) => {
                const count =
                  category === 'All'
                    ? allWallpapers.length
                    : allWallpapers.filter((w) => w.category === category).length;
                const isActive = selectedCategory === category;
                return (
                  <button
                    key={category}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setSelectedCategory(category)}
                    className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                      isActive
                        ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                        : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-900'
                    }`}
                  >
                    <span>{category}</span>
                    <span
                      className={`font-mono tabular-nums text-[11px] ${
                        isActive ? 'text-white/70 dark:text-zinc-600' : 'text-zinc-400 dark:text-zinc-500'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setShowSavedOnly((prev) => !prev)}
              aria-pressed={showSavedOnly}
              className={`min-h-[40px] px-3.5 py-2 rounded-lg border text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                showSavedOnly
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" fill={showSavedOnly ? 'currentColor' : 'none'} />
              <span>Saved Only ({savedIds.length})</span>
            </button>
          </div>

          {/* Row 3: Dynamic Tags Filter Bar */}
          {allTags.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mr-1 whitespace-nowrap">
                Filter by tag:
              </span>
              {visibleTags.map((tag) => {
                const isSelected = selectedTag === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setSelectedTag(isSelected ? null : tag)}
                    aria-pressed={isSelected}
                    className={`min-h-[34px] px-2.5 py-1 rounded-md border text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                      isSelected
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 hover:border-zinc-400 dark:hover:border-zinc-600'
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}

              {allTags.length > 12 && (
                <button
                  type="button"
                  onClick={() => setShowAllTags((prev) => !prev)}
                  className="min-h-[34px] px-2.5 py-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {showAllTags ? 'Show fewer tags' : `+${allTags.length - 12} more tags`}
                </button>
              )}

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="ml-auto min-h-[34px] px-3 py-1 rounded-md text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Clear filters</span>
                </button>
              )}
            </div>
          )}

          {/* Results Summary Line */}
          <div className="mt-6 mb-6 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <p className="font-mono tabular-nums">
              Showing {filteredWallpapers.length} of {allWallpapers.length} wallpapers
              {selectedCategory !== 'All' ? ` · ${selectedCategory}` : ''}
              {selectedTag ? ` · ${selectedTag}` : ''}
              {showSavedOnly ? ' · Saved' : ''}
            </p>
          </div>

          {/* Widescreen PC Wallpaper Grid or Clean Empty State */}
          {allWallpapers.length === 0 ? (
            <div className="py-16 px-6 text-center rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-800">
              <p className="font-serif text-xl font-medium text-zinc-900 dark:text-zinc-100">
                {isLoading ? 'Loading wallpapers...' : 'No wallpapers available yet.'}
              </p>
              <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400 max-w-md mx-auto leading-relaxed">
                New widescreen and ultrawide PC wallpapers will appear here as soon as they are published.
              </p>
            </div>
          ) : displayedWallpapers.length > 0 ? (
            <div className="space-y-12">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-7 gap-y-9 items-start">
                {displayedWallpapers.map((wallpaper) => (
                  <WallpaperCard
                    key={wallpaper.id}
                    wallpaper={wallpaper}
                    isSaved={savedIds.includes(wallpaper.id)}
                    downloadCount={getDownloadCount(wallpaper)}
                    activeTag={selectedTag}
                    onToggleSave={handleToggleSave}
                    onSelectWallpaper={(w) => setActiveWallpaperId(w.id)}
                    onSelectTag={(tag) =>
                      setSelectedTag((prev) => (prev === tag ? null : tag))
                    }
                    onDownloaded={handleDownloaded}
                    onDimensionsDetected={handleDimensionsDetected}
                  />
                ))}

                {isLoadingMore &&
                  Array.from({
                    length: Math.min(3, Math.max(1, filteredWallpapers.length - visibleCount)),
                  }).map((_, idx) => (
                    <div key={`skeleton-${idx}`} aria-hidden="true" className="animate-pulse">
                      <div className="w-full aspect-video rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-200/70 dark:bg-zinc-800/70" />
                      <div className="mt-3 space-y-2">
                        <div className="h-4 w-2/3 rounded bg-zinc-200 dark:bg-zinc-800" />
                        <div className="h-3 w-1/2 rounded bg-zinc-200/80 dark:bg-zinc-800/80" />
                      </div>
                    </div>
                  ))}
              </div>

              {visibleCount < filteredWallpapers.length && (
                <div className="pt-6 pb-12 text-center">
                  <button
                    type="button"
                    onClick={handleLoadMore}
                    disabled={isLoadingMore}
                    aria-busy={isLoadingMore}
                    className="min-h-[44px] px-8 py-3 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold text-zinc-900 dark:text-zinc-100 hover:border-blue-600 dark:hover:border-blue-500 transition-colors cursor-pointer shadow-sm inline-flex items-center gap-2 disabled:opacity-70 disabled:cursor-wait"
                  >
                    {isLoadingMore ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-blue-600 dark:text-blue-400" />
                        <span>Loading wallpapers…</span>
                      </>
                    ) : (
                      <span>
                        Load More Wallpapers ({filteredWallpapers.length - visibleCount} remaining)
                      </span>
                    )}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="py-20 px-6 text-center rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-800">
              <p className="font-serif text-xl font-medium text-zinc-900 dark:text-zinc-100">
                No wallpapers match your current filter combination.
              </p>
              <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
                {showSavedOnly && savedIds.length === 0
                  ? 'You have not saved any wallpapers yet. Bookmark any wallpaper in the gallery to collect it here.'
                  : 'Try clearing the active tag or switching back to all monitor ratios.'}
              </p>
              <button
                type="button"
                onClick={handleResetFilters}
                className="mt-6 min-h-[42px] px-5 py-2 rounded-lg bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
              >
                Reset All Filters
              </button>
            </div>
          )}
        </section>

        {/* Bottom Community Contribution Callout -> Separate /submit.html page */}
        <section className="max-w-7xl mx-auto px-6 pt-6 pb-2">
          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 p-6 md:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div>
              <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Community Contribution
              </p>
              <h2 className="mt-1 font-serif text-xl md:text-2xl font-medium tracking-tight text-zinc-950 dark:text-white">
                Share a PC wallpaper with the archive
              </h2>
              <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400 max-w-xl">
                Upload high-resolution PNG or JPEG desktop wallpapers for review on our dedicated submission page.
              </p>
            </div>
            <a
              href="/submit.html"
              className="min-h-[44px] px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
            >
              <span>Submit Wallpaper</span>
              <ArrowUpRight className="w-4 h-4" />
            </a>
          </div>
        </section>
      </main>

      {/* Quiet Compact Bottom Layer */}
      <footer className="border-t border-zinc-200 dark:border-zinc-800 mt-12">
        <div className="max-w-7xl mx-auto px-6 py-5 space-y-3 text-[11px] text-zinc-500 dark:text-zinc-400">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-semibold text-zinc-900 dark:text-zinc-100">Wall.7vn</span>
              <span aria-hidden="true">·</span>
              <span>Curated PC Wallpaper Archive</span>
            </div>

            <div className="flex flex-wrap items-center gap-3.5">
              {categories
                .filter((c) => c !== 'All')
                .map((category) => (
                  <button
                    key={category}
                    type="button"
                    onClick={() => {
                      setSelectedCategory(category);
                      setShowSavedOnly(false);
                      scrollToArchive();
                    }}
                    className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors cursor-pointer"
                  >
                    {category}
                  </button>
                ))}
              <a
                href="/submit.html"
                className="font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
              >
                Submit Wallpaper
              </a>
            </div>
          </div>

          <div className="pt-3 border-t border-zinc-200/70 dark:border-zinc-800/70 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3.5">
              <a
                href="/faq.html"
                className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors whitespace-nowrap"
              >
                FAQ
              </a>
              <span aria-hidden="true">·</span>
              <a
                href="/privacy.html"
                className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors whitespace-nowrap"
              >
                Privacy Policy
              </a>
              <span aria-hidden="true">·</span>
              <a
                href="/contact.html"
                className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors whitespace-nowrap"
              >
                Contact
              </a>
            </div>

            <a
              href="mailto:adheeexe@gmail.com"
              className="font-mono hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              adheeexe@gmail.com
            </a>
          </div>
        </div>
      </footer>

      {/* Fullscreen Lightbox & Export Studio */}
      <WallpaperLightbox
        wallpaper={activeWallpaper}
        allWallpapers={
          filteredWallpapers.length > 0 ? filteredWallpapers : allWallpapers
        }
        isSaved={activeWallpaper ? savedIds.includes(activeWallpaper.id) : false}
        downloadCount={activeWallpaper ? getDownloadCount(activeWallpaper) : 0}
        onClose={() => setActiveWallpaperId(null)}
        onNavigate={(next) => setActiveWallpaperId(next.id)}
        onToggleSave={handleToggleSave}
        onSelectTag={(tag) => {
          setSelectedTag(tag);
          scrollToArchive();
        }}
        onSelectCategory={(cat) => {
          setSelectedCategory(cat);
          scrollToArchive();
        }}
        onDownloaded={handleDownloaded}
        onDimensionsDetected={handleDimensionsDetected}
      />

      {/* Dedicated /admin Portal (hidden from public navigation) */}
      <AdminModal
        isOpen={isAdminOpen}
        adminToken={adminToken}
        wallpapers={allWallpapers}
        existingCategories={categories}
        onClose={handleCloseAdmin}
        onTokenChange={setAdminToken}
        onRefreshWallpapers={loadWallpapers}
      />
    </div>
  );
}
