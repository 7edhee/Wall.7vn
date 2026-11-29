import { useEffect, useState } from 'react';
import { ArrowLeft, Check, ChevronDown, Copy, Mail, Moon, Shield, HelpCircle, Sun } from 'lucide-react';

const CONTACT_EMAIL = 'adheeexe@gmail.com';
const THEME_STORAGE_KEY = 'wall7vn_theme_v1';

type InfoTab = 'faq' | 'privacy' | 'contact';

interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    id: 'resolutions',
    question: 'Which PC monitor resolutions and aspect ratios are supported?',
    answer:
      'Wall.7vn focuses exclusively on desktop monitors—standard 16:9 widescreen and 21:9 ultrawide displays. Every wallpaper can be downloaded in its original upload quality or exported as PNG/JPEG scaled to 1920×1080, 2560×1440, 3840×2160 (4K), 5120×2880 (5K), 3440×1440, or 5120×2160.',
  },
  {
    id: 'submit',
    question: 'How do I submit a wallpaper to Wall.7vn?',
    answer:
      'Visit the Submit Wallpaper page to upload a PNG or JPEG file up to 15 MB along with a title, category, tags, and optional creator credit. Submissions go into a review queue before appearing in the public gallery.',
  },
  {
    id: 'trending',
    question: 'How are Trending, Recent, and download counts calculated?',
    answer:
      'Recent orders wallpapers by publish time. Most and Least Downloaded reflect total persistent downloads, while Trending weights downloads from the last 24 hours and 14 days alongside recent additions.',
  },
  {
    id: 'saved',
    question: 'Do I need an account to save bookmarks?',
    answer:
      'No account is required. Bookmarks and your light/dark surface preference are stored locally in your browser so your saved list stays private on your device.',
  },
  {
    id: 'credits',
    question: 'How can I request a credit update or wallpaper removal?',
    answer: `Send an email to ${CONTACT_EMAIL} with the wallpaper title and your request. Attribution updates and removal requests are handled promptly.`,
  },
];

function resolveActiveTab(): InfoTab {
  if (typeof window === 'undefined') return 'faq';
  const path = window.location.pathname.toLowerCase();
  if (path.startsWith('/privacy')) return 'privacy';
  if (path.startsWith('/contact')) return 'contact';
  return 'faq';
}

export default function InfoPage() {
  const activeTab = resolveActiveTab();
  const [openFaqId, setOpenFaqId] = useState<string | null>(FAQ_ITEMS[0].id);
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
  }, [isDark]);

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(CONTACT_EMAIL);
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 2000);
    } catch {
      // Fallback ignored if clipboard permission denied
    }
  };

  const tabLinkClass = (tab: InfoTab) =>
    `min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
      activeTab === tab
        ? 'bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950'
        : 'border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
    }`;

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAF9] dark:bg-[#050505] text-zinc-900 dark:text-zinc-100 transition-colors duration-200">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-[#FAFAF9]/90 dark:bg-[#050505]/90 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-6">
          <a
            href="/"
            className="text-lg font-bold tracking-tight text-zinc-950 dark:text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
          >
            Wall.7vn
          </a>

          <nav
            aria-label="Archive information pages"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-zinc-600 dark:text-zinc-400"
          >
            <a
              href="/faq.html"
              className={`hover:text-zinc-950 dark:hover:text-white underline-offset-4 transition-colors whitespace-nowrap ${
                activeTab === 'faq' ? 'text-zinc-950 dark:text-white underline' : 'hover:underline'
              }`}
            >
              FAQ
            </a>
            <a
              href="/privacy.html"
              className={`hover:text-zinc-950 dark:hover:text-white underline-offset-4 transition-colors whitespace-nowrap ${
                activeTab === 'privacy' ? 'text-zinc-950 dark:text-white underline' : 'hover:underline'
              }`}
            >
              Privacy Policy
            </a>
            <a
              href="/contact.html"
              className={`hover:text-zinc-950 dark:hover:text-white underline-offset-4 transition-colors whitespace-nowrap ${
                activeTab === 'contact' ? 'text-zinc-950 dark:text-white underline' : 'hover:underline'
              }`}
            >
              Contact
            </a>
            <a
              href="/submit.html"
              className="hover:text-zinc-950 dark:hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap"
            >
              Submit Wallpaper
            </a>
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

      <main className="flex-1 max-w-4xl w-full mx-auto px-6 py-8 md:py-12">
        {/* Compact page switcher */}
        <div className="flex flex-wrap items-center gap-2 mb-6">
          <a href="/faq.html" className={tabLinkClass('faq')}>
            <HelpCircle className="w-3.5 h-3.5" />
            <span>FAQ</span>
          </a>
          <a href="/privacy.html" className={tabLinkClass('privacy')}>
            <Shield className="w-3.5 h-3.5" />
            <span>Privacy Policy</span>
          </a>
          <a href="/contact.html" className={tabLinkClass('contact')}>
            <Mail className="w-3.5 h-3.5" />
            <span>Contact</span>
          </a>
        </div>

        {activeTab === 'faq' && (
          <section
            aria-labelledby="faq-heading"
            className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 p-6 md:p-8"
          >
            <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
              Frequently Asked Questions
            </p>
            <h1
              id="faq-heading"
              className="mt-1 font-serif text-2xl md:text-3xl font-medium tracking-tight text-zinc-950 dark:text-white"
            >
              Archive &amp; export guide
            </h1>

            <div className="mt-6 divide-y divide-zinc-200 dark:divide-zinc-800">
              {FAQ_ITEMS.map((item) => {
                const isOpen = openFaqId === item.id;
                return (
                  <div key={item.id} className="py-4 first:pt-0 last:pb-0">
                    <button
                      type="button"
                      onClick={() => setOpenFaqId(isOpen ? null : item.id)}
                      aria-expanded={isOpen}
                      className="w-full flex items-center justify-between gap-4 text-left text-sm md:text-base font-semibold text-zinc-900 dark:text-zinc-100 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
                    >
                      <span>{item.question}</span>
                      <ChevronDown
                        className={`w-4 h-4 shrink-0 text-zinc-400 transition-transform duration-200 ${
                          isOpen ? 'rotate-180 text-blue-600 dark:text-blue-400' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <p className="mt-2.5 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                        {item.answer}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {activeTab === 'privacy' && (
          <section
            aria-labelledby="privacy-heading"
            className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 p-6 md:p-8"
          >
            <div className="flex items-center gap-3 pb-5 border-b border-zinc-200 dark:border-zinc-800">
              <div className="w-10 h-10 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-zinc-800 dark:text-zinc-200">
                <Shield className="w-4 h-4" />
              </div>
              <div>
                <h1
                  id="privacy-heading"
                  className="font-serif text-2xl md:text-3xl font-medium tracking-tight text-zinc-950 dark:text-white"
                >
                  Privacy Policy
                </h1>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Wall.7vn · Curated PC Wallpaper Archive
                </p>
              </div>
            </div>

            <div className="mt-6 space-y-6 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-900 dark:text-zinc-100">
                  1. No Accounts or Tracking Cookies
                </h2>
                <p className="mt-1.5">
                  Wall.7vn does not require user registration and does not use advertising cookies, behavioral trackers, or third-party analytics profiles.
                </p>
              </div>

              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-900 dark:text-zinc-100">
                  2. Browser-Local Preferences
                </h2>
                <p className="mt-1.5">
                  Your saved wallpaper bookmarks and surface theme preference (Light or Dark) are stored strictly in your browser&apos;s local storage on your device and are never transmitted to external marketing services.
                </p>
              </div>

              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-900 dark:text-zinc-100">
                  3. Anonymous Download Counts
                </h2>
                <p className="mt-1.5">
                  When you download a wallpaper, Wall.7vn increments a numeric counter and timestamp for that wallpaper to power Popular, Least Downloaded, and Trending sorting. No personal identity or IP profile is attached to download counts.
                </p>
              </div>

              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-900 dark:text-zinc-100">
                  4. Community Wallpaper Submissions
                </h2>
                <p className="mt-1.5">
                  Files and optional metadata (title, category, tags, optional creator credit, and notes) uploaded through the submission page are held in a private review queue prior to publication. Please avoid embedding personal contact details or private metadata inside submitted image files.
                </p>
              </div>

              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-900 dark:text-zinc-100">
                  5. Removal &amp; Contact
                </h2>
                <p className="mt-1.5">
                  For copyright concerns, attribution corrections, or privacy inquiries, email{' '}
                  <a
                    href={`mailto:${CONTACT_EMAIL}`}
                    className="font-medium text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    {CONTACT_EMAIL}
                  </a>
                  .
                </p>
              </div>
            </div>
          </section>
        )}

        {activeTab === 'contact' && (
          <section
            aria-labelledby="contact-heading"
            className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 p-6 md:p-8"
          >
            <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
              Contact Details
            </p>
            <h1
              id="contact-heading"
              className="mt-1 font-serif text-2xl md:text-3xl font-medium tracking-tight text-zinc-950 dark:text-white"
            >
              Get in touch
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400 max-w-2xl">
              Reach out for creator credit updates, wallpaper removal requests, submission questions, or feedback on the archive.
            </p>

            <div className="mt-6 p-5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Mail className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <a
                    href={`mailto:${CONTACT_EMAIL}`}
                    className="text-sm md:text-base font-mono font-medium text-zinc-900 dark:text-zinc-100 hover:text-blue-600 dark:hover:text-blue-400 break-all"
                  >
                    {CONTACT_EMAIL}
                  </a>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyEmail()}
                    aria-label="Copy contact email address"
                    className="min-h-[36px] px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    {copiedEmail ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                  <a
                    href={`mailto:${CONTACT_EMAIL}`}
                    className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors"
                  >
                    <span>Send Email</span>
                  </a>
                </div>
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Direct archive inbox · Attribution updates, takedown requests &amp; general support
              </p>
            </div>
          </section>
        )}
      </main>

      {/* Small Compact Bottom Layer */}
      <footer className="border-t border-zinc-200 dark:border-zinc-800 mt-10">
        <div className="max-w-7xl mx-auto px-6 py-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-[11px] text-zinc-500 dark:text-zinc-400">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-semibold text-zinc-900 dark:text-zinc-100">Wall.7vn</span>
            <span aria-hidden="true">·</span>
            <span>Curated PC Wallpaper Archive</span>
            <span aria-hidden="true">·</span>
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="font-mono hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              {CONTACT_EMAIL}
            </a>
          </div>
          <div className="flex flex-wrap items-center gap-3.5">
            <a href="/faq.html" className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors">
              FAQ
            </a>
            <a href="/privacy.html" className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors">
              Privacy Policy
            </a>
            <a href="/contact.html" className="hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors">
              Contact
            </a>
            <a href="/submit.html" className="font-medium text-blue-600 dark:text-blue-400 hover:underline">
              Submit Wallpaper
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
