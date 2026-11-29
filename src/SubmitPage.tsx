import { useEffect, useState } from 'react';
import { ArrowLeft, Moon, Sun } from 'lucide-react';
import { SubmitWallpaperSection } from './components/SubmitWallpaperSection';
import { Wallpaper } from './types/wallpaper';

const THEME_STORAGE_KEY = 'wall7vn_theme_v1';

export default function SubmitPage() {
  const [categories, setCategories] = useState<string[]>([]);
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
  }, [isDark]);

  useEffect(() => {
    fetch('/api/wallpapers')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { wallpapers?: Wallpaper[] } | null) => {
        if (!Array.isArray(data?.wallpapers)) return;
        const unique = Array.from(
          new Set(data.wallpapers.map((w) => w.category).filter(Boolean))
        ).sort((a, b) => a.localeCompare(b));
        setCategories(unique);
      })
      .catch(() => {
        // Fallback to built-in default category suggestions
      });
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAF9] dark:bg-[#050505] text-zinc-900 dark:text-zinc-100 transition-colors duration-200">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-[#FAFAF9]/90 dark:bg-[#050505]/90 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="/"
            className="text-lg font-bold tracking-tight text-zinc-950 dark:text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
          >
            Wall.7vn
          </a>

          <nav
            aria-label="Submission page navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-zinc-600 dark:text-zinc-400"
          >
            <a
              href="/"
              className="hover:text-zinc-950 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Gallery Archive
            </a>
            <span className="text-zinc-950 dark:text-white underline underline-offset-4 whitespace-nowrap shrink-0">
              Submit Wallpaper
            </span>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsDark((prev) => !prev)}
              aria-label={isDark ? 'Switch to light surface' : 'Switch to dark OLED surface'}
              className="min-h-[40px] px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{isDark ? 'Light Surface' : 'Dark Surface'}</span>
            </button>

            <a
              href="/"
              className="min-h-[40px] px-4 py-2 rounded-lg bg-zinc-950 dark:bg-zinc-100 text-white dark:text-zinc-950 hover:bg-zinc-800 dark:hover:bg-white text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Gallery</span>
            </a>
          </div>
        </div>
      </header>

      <main className="flex-1 py-6 md:py-10">
        <SubmitWallpaperSection existingCategories={categories} />
      </main>

      <footer className="border-t border-zinc-200 dark:border-zinc-800 mt-10">
        <div className="max-w-7xl mx-auto px-6 py-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-[11px] text-zinc-500 dark:text-zinc-400">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-semibold text-zinc-900 dark:text-zinc-100">Wall.7vn</span>
            <span aria-hidden="true">·</span>
            <span>Curated PC Wallpaper Archive</span>
            <span aria-hidden="true">·</span>
            <a
              href="mailto:adheeexe@gmail.com"
              className="font-mono hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              adheeexe@gmail.com
            </a>
          </div>
          <div className="flex flex-wrap items-center gap-3.5">
            <a
              href="/faq.html"
              className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              FAQ
            </a>
            <a
              href="/privacy.html"
              className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              Privacy Policy
            </a>
            <a
              href="/contact.html"
              className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              Contact
            </a>
            <a
              href="/"
              className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              Browse All Wallpapers
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
