import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Film,
  Instagram,
  Play,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

gsap.registerPlugin(ScrollTrigger);

export interface InstagramContributor {
  handle: string;
  role: string;
  url: string;
  isPageAdmin?: boolean;
}

export interface KeyHighlightItem {
  id: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  videoSrc: string;
  paragraphs: string[];
  tagsLine?: string;
  contributors: InstagramContributor[];
}

export const KV_DAHOD_INSTAGRAM = {
  handle: 'kv_dahod',
  url: 'https://www.instagram.com/kv_dahod/',
  adminHandle: 'i_mdhv',
};

const CONTRIBUTOR_PROFILES: Record<string, InstagramContributor> = {
  'i_mdhv': {
    handle: 'i_mdhv',
    role: 'Admin · @kv_dahod Instagram Page',
    url: 'https://www.instagram.com/i_mdhv/',
    isPageAdmin: true,
  },
  'chhavii._.10': {
    handle: 'chhavii._.10',
    role: 'Event Capture & Contributor',
    url: 'https://www.instagram.com/chhavii._.10/',
  },
  'kashish_sinha246': {
    handle: 'kashish_sinha246',
    role: 'Event Capture & Contributor',
    url: 'https://www.instagram.com/kashish_sinha246/',
  },
  'zala_hiyansh': {
    handle: 'zala_hiyansh',
    role: 'Event Capture & Contributor',
    url: 'https://www.instagram.com/zala_hiyansh/',
  },
  'harshal.379': {
    handle: 'harshal.379',
    role: 'Event Capture & Contributor',
    url: 'https://www.instagram.com/harshal.379/',
  },
  'avinas.2226': {
    handle: 'avinas.2226',
    role: 'Event Capture & Contributor',
    url: 'https://www.instagram.com/avinas.2226/',
  },
  'lowkey.m0hit': {
    handle: 'lowkey.m0hit',
    role: 'Annual Sports Meet Capture & Contributor',
    url: 'https://www.instagram.com/lowkey.m0hit/',
  },
};

export const ANNUAL_DAY_CONTRIBUTORS: InstagramContributor[] = [
  CONTRIBUTOR_PROFILES['i_mdhv'],
  CONTRIBUTOR_PROFILES['chhavii._.10'],
  CONTRIBUTOR_PROFILES['kashish_sinha246'],
  CONTRIBUTOR_PROFILES['zala_hiyansh'],
  CONTRIBUTOR_PROFILES['harshal.379'],
  CONTRIBUTOR_PROFILES['avinas.2226'],
];

export const ALL_INSTAGRAM_CONTRIBUTORS: InstagramContributor[] = [
  CONTRIBUTOR_PROFILES['i_mdhv'],
  CONTRIBUTOR_PROFILES['zala_hiyansh'],
  CONTRIBUTOR_PROFILES['kashish_sinha246'],
  CONTRIBUTOR_PROFILES['chhavii._.10'],
  CONTRIBUTOR_PROFILES['harshal.379'],
  CONTRIBUTOR_PROFILES['avinas.2226'],
  CONTRIBUTOR_PROFILES['lowkey.m0hit'],
];

export const KEY_HIGHLIGHTS: KeyHighlightItem[] = [
  {
    id: 'annual-day',
    eyebrow: 'KEY HIGHLIGHT 01 · ANNUAL DAY ARCHIVE REEL',
    title: 'Annual Day — Behind the Curtains to the Stage',
    subtitle:
      'Scroll to scrub through the stage performances, or open the highlight for the full story, sound, and contributor credits.',
    videoSrc: '/assets/aistudio/WhatsApp_Video_2026-12-06_at_10.17.50_PM_4e6bacbe.mp4',
    paragraphs: [
      "An evening filled with memories, laughter, performances, and unforgettable moments! ❤️ From the excitement behind the curtains to the magic on stage, Annual Day was truly a celebration to remember. Here's to the memories we made and the moments we'll cherish forever! 🎭🌟",
      'Special thanks to @i_mdhv, @chhavii._.10, @kashish_sinha246, @zala_hiyansh, @harshal.379, @avinas.2226 for capturing these awesome moments and sharing with us✨',
    ],
    contributors: ANNUAL_DAY_CONTRIBUTORS,
  },
  {
    id: 'annual-sports-meet-2026',
    eyebrow: 'KEY HIGHLIGHT 02 · ANNUAL SPORTS MEET 2026',
    title: 'Annual Sports Meet 2026 — Where Every Effort Counts!',
    subtitle:
      'Scroll to scrub through the track sprints and opening events, or open the highlight for the full Sports Day story and photographer credits.',
    videoSrc: '/assets/aistudio/Screen_Recording_2026-12-07_155931_-_Trim_d81d8e5d.mp4',
    paragraphs: [
      '🏆✨ A celebration of energy, determination, and the true spirit of sportsmanship.',
      "Annual Sports Meet is not just about winning medals or crossing finish lines — it's about teamwork, dedication, courage, and the unforgettable memories we create along the way.",
      'From the opening march to the final event, every moment reflected the enthusiasm, passion, and sportsmanship of our students. ❤️',
      "Here's to the champions, the participants, and everyone who made this day a memorable one!",
      'Annual Sports Meet 2026 — Where Every Effort Counts! 🏅',
      '#AnnualSportsMeet #SportsDay2026 #SchoolLife #Sportsmanship #TeamSpirit KendriyaVidyalaya KVS MemoriesThatMatter',
      'Special thanks to @i_mdhv, @zala_hiyansh, @kashish_sinha246, @chhavii._.10, @harshal.379 @avinas.2226, @lowkey.m0hit....✨🫶🏻for capturing and sharing these wonderful moments with us. Your contributions made these memories even more special! 📸❤️',
    ],
    contributors: ALL_INSTAGRAM_CONTRIBUTORS,
  },
];

export const ANNUAL_DAY_HIGHLIGHT = KEY_HIGHLIGHTS[0];

interface ScrollHighlightStageProps {
  highlight: KeyHighlightItem;
  onOpen: () => void;
}

function ScrollHighlightStage({ highlight, onOpen }: ScrollHighlightStageProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const scrubVideoRef = useRef<HTMLVideoElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const section = sectionRef.current;
    const video = scrubVideoRef.current;

    if (!section || !video) return;

    let ctx: gsap.Context | null = null;
    let targetTime = 0;
    let rafId: number | null = null;

    const applySeek = () => {
      rafId = null;
      if (!video.duration || Number.isNaN(video.duration)) return;

      const clamped = Math.max(0, Math.min(video.duration, targetTime));
      if (!video.seeking && Math.abs(video.currentTime - clamped) > 0.002) {
        video.currentTime = clamped;
      }
    };

    const scheduleSeek = (nextTime: number) => {
      targetTime = nextTime;
      if (rafId === null) {
        rafId = window.requestAnimationFrame(applySeek);
      }
    };

    const handleSeeked = () => {
      if (!video.duration || Number.isNaN(video.duration)) return;
      const clamped = Math.max(0, Math.min(video.duration, targetTime));
      if (Math.abs(video.currentTime - clamped) > 0.004) {
        video.currentTime = clamped;
      }
    };

    const setup = () => {
      if (ctx || !video.duration || Number.isNaN(video.duration)) return;

      video.pause();
      video.currentTime = 0;

      ctx = gsap.context(() => {
        ScrollTrigger.create({
          trigger: section,
          start: 'top top',
          end: () => `+=${window.innerHeight * 2.5}`,
          scrub: true,
          pin: true,
          anticipatePin: 1,
          invalidateOnRefresh: true,
          onUpdate: (self) => {
            scheduleSeek(self.progress * video.duration);
            if (progressBarRef.current) {
              progressBarRef.current.style.transform = `scaleX(${self.progress})`;
            }
          },
        });
      }, section);

      ScrollTrigger.sort();
      ScrollTrigger.refresh();
    };

    video.addEventListener('seeked', handleSeeked);

    if (video.readyState >= 1) {
      setup();
    } else {
      video.addEventListener('loadedmetadata', setup);
    }

    return () => {
      video.removeEventListener('loadedmetadata', setup);
      video.removeEventListener('seeked', handleSeeked);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      ctx?.revert();
    };
  }, [highlight.videoSrc]);

  return (
    <section
      ref={sectionRef}
      aria-label={`Key Highlight — ${highlight.title}`}
      className="relative h-screen w-full overflow-hidden border-b border-[var(--border-hairline)] bg-black"
    >
      <video
        ref={scrubVideoRef}
        src={highlight.videoSrc}
        muted
        playsInline
        preload="auto"
        controls={false}
        disablePictureInPicture
        className="absolute inset-0 h-full w-full object-cover"
      />

      {/* Editorial Contrast Scrim */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/92 via-black/45 to-black/35"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/80 via-black/30 to-transparent"
      />

      {/* Clickable Stage Surface to Open Highlight */}
      <div
        role="button"
        tabIndex={0}
        onClick={onOpen}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpen();
          }
        }}
        aria-label={`Open ${highlight.title} story and contributor credits`}
        className="relative z-10 mx-auto flex h-full w-full max-w-[1440px] cursor-pointer flex-col justify-between px-6 py-10 lg:px-12 lg:py-14"
      >
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/15 pb-4">
          <div className="flex items-center gap-3 font-mono text-[11px] font-medium tracking-[0.22em] text-[#C89F46] uppercase">
            <Film className="h-3.5 w-3.5 shrink-0" />
            <span>{highlight.eyebrow}</span>
          </div>

          <span className="font-mono text-[11px] tracking-[0.16em] text-[#D8D0C5] uppercase">
            Scroll to Scrub · Click to Open Highlight
          </span>
        </div>

        {/* Bottom Editorial Content */}
        <div className="grid grid-cols-1 items-end gap-8 lg:grid-cols-12">
          <div className="max-w-2xl lg:col-span-7">
            <h2 className="font-serif text-4xl leading-[1.08] font-normal text-[#F5F2EB] sm:text-5xl lg:text-[3.5rem]">
              {highlight.title}
            </h2>

            <p className="mt-4 max-w-xl text-sm leading-[1.7] text-[#D8D0C5] sm:text-base">
              {highlight.subtitle}
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpen();
                }}
                className="inline-flex cursor-pointer items-center gap-2.5 rounded-sm bg-[#D4A359] px-6 py-3 font-mono text-[11px] font-semibold tracking-[0.16em] text-[#0B0A09] uppercase transition-colors hover:bg-[#E2B46A] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D4A359]"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>Open Highlight Story</span>
              </button>

              <a
                href={KV_DAHOD_INSTAGRAM.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-2 rounded-sm border border-white/25 bg-black/50 px-5 py-3 font-mono text-[11px] font-medium tracking-[0.14em] text-[#F5F2EB] uppercase backdrop-blur-sm transition-colors hover:border-[#D4A359] hover:text-[#D4A359]"
              >
                <Instagram className="h-3.5 w-3.5" />
                <span>@{KV_DAHOD_INSTAGRAM.handle}</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>

          {/* Unboxed Contributor Attribution Rail */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="border-t border-white/15 pt-5 lg:col-span-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8"
          >
            <p className="font-mono text-[11px] tracking-[0.18em] text-[#C89F46] uppercase">
              Captured &amp; Shared By · Admin @{KV_DAHOD_INSTAGRAM.adminHandle}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-3 lg:grid-cols-2">
              {highlight.contributors.map((person) => (
                <a
                  key={person.handle}
                  href={person.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex items-center justify-between gap-2 border-b border-white/10 py-1.5 text-xs text-[#E8E2D7] transition-colors hover:border-[#D4A359] hover:text-[#D4A359]"
                >
                  <span className="truncate font-mono">@{person.handle}</span>
                  <ArrowUpRight className="h-3 w-3 shrink-0 opacity-60 transition-opacity group-hover:opacity-100" />
                </a>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Scroll Progress Hairline */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute right-0 bottom-0 left-0 z-20 h-[3px] bg-white/15"
      >
        <div
          ref={progressBarRef}
          style={{ transform: 'scaleX(0)' }}
          className="h-full w-full origin-left bg-[#D4A359]"
        />
      </div>
    </section>
  );
}

export function KeyHighlightsSection() {
  const modalVideoRef = useRef<HTMLVideoElement | null>(null);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const activeHighlight =
    activeIndex !== null ? KEY_HIGHLIGHTS[activeIndex] ?? null : null;

  useEffect(() => {
    if (activeIndex === null) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveIndex(null);
      } else if (e.key === 'ArrowLeft') {
        setActiveIndex((prev) =>
          prev === null
            ? null
            : (prev - 1 + KEY_HIGHLIGHTS.length) % KEY_HIGHLIGHTS.length
        );
      } else if (e.key === 'ArrowRight') {
        setActiveIndex((prev) =>
          prev === null ? null : (prev + 1) % KEY_HIGHLIGHTS.length
        );
      }
    };

    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
      if (modalVideoRef.current) {
        modalVideoRef.current.pause();
      }
    };
  }, [activeIndex]);

  return (
    <>
      {KEY_HIGHLIGHTS.map((highlight, index) => (
        <ScrollHighlightStage
          key={highlight.id}
          highlight={highlight}
          onOpen={() => setActiveIndex(index)}
        />
      ))}

      {/* Highlight Story Modal */}
      {activeHighlight && activeIndex !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activeHighlight.title}
          onClick={() => setActiveIndex(null)}
          className="fixed inset-0 z-50 flex flex-col bg-[#070605]/96 text-[#F4EFE6] backdrop-blur-md"
        >
          {/* Top Bar */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex flex-wrap items-center justify-between gap-4 border-b border-[rgba(244,239,230,0.1)] px-5 py-3.5 lg:px-8"
          >
            <div className="flex items-center gap-3 font-mono text-xs text-[#A89F91]">
              <span className="text-[#D4A359]">{activeHighlight.eyebrow}</span>
              <span aria-hidden="true">/</span>
              <span className="tabular-nums">
                {String(activeIndex + 1).padStart(2, '0')} of{' '}
                {String(KEY_HIGHLIGHTS.length).padStart(2, '0')}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {KEY_HIGHLIGHTS.length > 1 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setActiveIndex(
                        (activeIndex - 1 + KEY_HIGHLIGHTS.length) %
                          KEY_HIGHLIGHTS.length
                      )
                    }
                    aria-label="Previous key highlight"
                    className="inline-flex min-h-[40px] cursor-pointer items-center gap-1 rounded-sm border border-[rgba(244,239,230,0.16)] px-3 py-1.5 font-mono text-[11px] text-[#F4EFE6] transition-colors hover:border-[#D4A359] hover:text-[#D4A359]"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    <span className="hidden sm:inline">Prev Reel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveIndex((activeIndex + 1) % KEY_HIGHLIGHTS.length)
                    }
                    aria-label="Next key highlight"
                    className="inline-flex min-h-[40px] cursor-pointer items-center gap-1 rounded-sm border border-[rgba(244,239,230,0.16)] px-3 py-1.5 font-mono text-[11px] text-[#F4EFE6] transition-colors hover:border-[#D4A359] hover:text-[#D4A359]"
                  >
                    <span className="hidden sm:inline">Next Reel</span>
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => setActiveIndex(null)}
                aria-label="Close highlight story"
                className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-sm border border-[rgba(244,239,230,0.16)] px-3.5 py-1.5 text-xs font-medium text-[#F4EFE6] transition-colors hover:border-[#D4A359] hover:text-[#D4A359]"
              >
                <span>Close</span>
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Modal Body */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-12"
          >
            {/* Video Stage */}
            <div className="flex items-center justify-center bg-[#070605] p-6 lg:col-span-7 lg:p-10">
              <div className="relative w-full max-w-3xl overflow-hidden rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#141210]">
                <video
                  key={activeHighlight.id}
                  ref={modalVideoRef}
                  src={activeHighlight.videoSrc}
                  controls
                  autoPlay
                  playsInline
                  preload="metadata"
                  className="max-h-[68vh] w-full bg-black object-contain"
                />
              </div>
            </div>

            {/* Highlight Message & Instagram Credits Rail */}
            <aside className="flex flex-col justify-between border-t border-[rgba(244,239,230,0.1)] bg-[#110F0E] p-6 lg:col-span-5 lg:border-t-0 lg:border-l lg:p-8">
              <div>
                <p className="font-mono text-[11px] tracking-[0.2em] text-[#D4A359] uppercase">
                  {activeHighlight.eyebrow}
                </p>
                <h2 className="mt-2 font-serif text-3xl font-medium text-[#F4EFE6]">
                  {activeHighlight.title}
                </h2>

                {/* Highlight Story Text */}
                <div className="mt-5 space-y-4 border-y border-[rgba(244,239,230,0.1)] py-5 text-sm leading-[1.8] text-[#E8E2D7]">
                  {activeHighlight.paragraphs.map((paragraph, index) => (
                    <p
                      key={index}
                      className={
                        paragraph.startsWith('#')
                          ? 'font-mono text-xs leading-relaxed text-[#D4A359]'
                          : undefined
                      }
                    >
                      {paragraph}
                    </p>
                  ))}
                </div>

                {/* Official KV Dahod Instagram Page Card */}
                <div className="mt-6 rounded-sm border border-[rgba(212,163,89,0.35)] bg-[#181513] p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="flex items-center gap-1.5 font-mono text-[11px] font-semibold tracking-[0.14em] text-[#D4A359] uppercase">
                        <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                        <span>Official Instagram Page</span>
                      </p>
                      <p className="mt-1 text-sm font-medium text-[#F4EFE6]">
                        @{KV_DAHOD_INSTAGRAM.handle}
                      </p>
                      <p className="mt-1 text-xs text-[#A89F91]">
                        Page Admin:{' '}
                        <a
                          href={`https://www.instagram.com/${KV_DAHOD_INSTAGRAM.adminHandle}/`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-mono text-[#D4A359] underline-offset-4 hover:underline"
                        >
                          @{KV_DAHOD_INSTAGRAM.adminHandle}
                        </a>
                      </p>
                    </div>

                    <a
                      href={KV_DAHOD_INSTAGRAM.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-sm border border-[rgba(244,239,230,0.2)] px-3 py-1.5 font-mono text-[11px] text-[#F4EFE6] transition-colors hover:border-[#D4A359] hover:text-[#D4A359]"
                    >
                      <Instagram className="h-3.5 w-3.5" />
                      <span>Visit</span>
                      <ArrowUpRight className="h-3 w-3" />
                    </a>
                  </div>
                </div>

                {/* Contributor Instagram IDs */}
                <div className="mt-6">
                  <p className="font-mono text-[11px] tracking-[0.18em] text-[#A89F91] uppercase">
                    Photographer &amp; Reel Instagram IDs
                  </p>

                  <div className="mt-3 divide-y divide-[rgba(244,239,230,0.08)] border-y border-[rgba(244,239,230,0.08)]">
                    {activeHighlight.contributors.map((person) => (
                      <a
                        key={person.handle}
                        href={person.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group flex items-center justify-between gap-3 py-3 text-sm transition-colors hover:text-[#D4A359]"
                      >
                        <div className="min-w-0">
                          <p className="flex items-center gap-2 font-mono text-xs font-medium text-[#F4EFE6] group-hover:text-[#D4A359]">
                            <Instagram className="h-3.5 w-3.5 shrink-0 text-[#D4A359]" />
                            <span>@{person.handle}</span>
                          </p>
                          <p className="mt-0.5 text-xs text-[#A89F91]">
                            {person.role}
                          </p>
                        </div>

                        <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[11px] text-[#A89F91] group-hover:text-[#D4A359]">
                          <span>instagram.com/{person.handle}</span>
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </span>
                      </a>
                    ))}
                  </div>
                </div>
              </div>
            </aside>
          </div>
        </div>
      )}
    </>
  );
}
