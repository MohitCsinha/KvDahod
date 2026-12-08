import { ArrowRight } from 'lucide-react';
import { useArchive } from '../context/ArchiveContext';
import { Album, PageRoute, Photograph } from '../types/archive';
import { KeyHighlightsSection } from './KeyHighlightsSection';
import ScrollVideo from './ScrollVideo';

interface HomePageProps {
  onNavigate: (page: PageRoute) => void;
  onOpenGalleryWithFilter?: (opts: { categoryId?: string; albumId?: string }) => void;
  onOpenAlbumDetail?: (album: Album) => void;
  onOpenPhoto?: (photo: Photograph, list: Photograph[]) => void;
}

export function HomePage({ onNavigate }: HomePageProps) {
  const { coverSettings, coverLoaded } = useArchive();

  const heroOverlayContent = (
    <div className="mx-auto w-full max-w-[1440px] px-6 lg:px-12">
      <div className="max-w-3xl">
        <p className="font-mono text-[11px] font-medium tracking-[0.22em] text-[#C89F46] uppercase">
          {coverSettings.eyebrow}
        </p>

        <h1 className="mt-6 font-serif text-5xl leading-[1.06] font-normal tracking-[-0.01em] text-[#F5F2EB] sm:text-6xl lg:text-[4.25rem]">
          {coverSettings.headline}
        </h1>

        <p className="mt-7 max-w-xl text-base leading-[1.7] text-[#C9C2B6] sm:text-[17px]">
          {coverSettings.description}
        </p>

        <div className="mt-10 flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={() => onNavigate('gallery')}
            className="inline-flex cursor-pointer items-center gap-2.5 rounded-full bg-[#F5F2EB] px-7 py-3.5 font-mono text-[11px] font-medium tracking-[0.14em] text-[#0B0B0B] uppercase transition-opacity duration-150 hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#C89F46]"
          >
            <span>{coverSettings.primaryCtaLabel}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('albums')}
            className="inline-flex cursor-pointer items-center rounded-full border border-white/25 bg-black/35 px-7 py-3.5 font-mono text-[11px] font-medium tracking-[0.14em] text-[#F5F2EB] uppercase backdrop-blur-sm transition-colors duration-150 hover:border-[#C89F46] hover:text-[#C89F46] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#C89F46]"
          >
            {coverSettings.secondaryCtaLabel}
          </button>
        </div>
      </div>
    </div>
  );

  if (!coverLoaded) {
    return (
      <div className="bg-[var(--bg-canvas)] text-[var(--text-primary)]">
        <section className="relative h-screen w-full overflow-hidden border-b border-[var(--border-hairline)] bg-[#0B0B0B]">
          <div className="relative z-10 flex h-full w-full items-center">
            {heroOverlayContent}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {coverSettings.mediaType === 'image' ? (
        <section className="relative h-screen w-full overflow-hidden border-b border-[var(--border-hairline)] bg-black">
          <img
            src={coverSettings.mediaUrl}
            alt={coverSettings.headline}
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/85 via-black/55 to-black/25"
          />
          <div className="relative z-10 flex h-full w-full items-center">
            {heroOverlayContent}
          </div>
        </section>
      ) : (
        <ScrollVideo
          key={`${coverSettings.mediaUrl}::${coverSettings.videoMode}`}
          videoSrc={coverSettings.mediaUrl}
          mode={coverSettings.videoMode}
        >
          {heroOverlayContent}
        </ScrollVideo>
      )}

      <KeyHighlightsSection />
    </div>
  );
}
