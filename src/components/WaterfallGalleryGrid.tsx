import { Download, Lock } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useArchive } from '../context/ArchiveContext';
import { Photograph } from '../types/archive';
import { ArchivalMedia } from './ArchivalMedia';

const INITIAL_BATCH_SIZE = 9;
const SCROLL_BATCH_SIZE = 9;

function getResponsiveColumnCount(): number {
  if (typeof window === 'undefined') return 3;
  if (window.innerWidth >= 1024) return 3;
  if (window.innerWidth >= 640) return 2;
  return 1;
}

function getAspectWeight(photo: Photograph): number {
  if (photo.aspectRatio === '3:4') return 1.33;
  if (photo.aspectRatio === '16:9') return 0.56;
  return 0.75;
}

function getPlaceholderAspectClass(photo: Photograph): string {
  if (photo.aspectRatio === '3:4') return 'aspect-[3/4]';
  if (photo.aspectRatio === '16:9') return 'aspect-[16/9]';
  return 'aspect-[4/3]';
}

interface WaterfallTileProps {
  photo: Photograph;
  allPhotos: Photograph[];
  categoryName: string;
  albumTitle: string;
  showCaption: boolean;
  onOpenPhoto: (photo: Photograph, list: Photograph[]) => void;
}

function WaterfallTile({
  photo,
  allPhotos,
  categoryName,
  albumTitle,
  showCaption,
  onOpenPhoto,
}: WaterfallTileProps) {
  const tileRef = useRef<HTMLElement | null>(null);
  const supportsObserver =
    typeof window !== 'undefined' && 'IntersectionObserver' in window;

  const [shouldRenderMedia, setShouldRenderMedia] = useState(!supportsObserver);
  const [isRevealed, setIsRevealed] = useState(!supportsObserver);

  useEffect(() => {
    const el = tileRef.current;
    if (!el || !supportsObserver) return;

    const mediaObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShouldRenderMedia(true);
          mediaObserver.disconnect();
        }
      },
      { rootMargin: '450px 0px', threshold: 0.01 }
    );

    const revealObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsRevealed(true);
          revealObserver.disconnect();
        }
      },
      { rootMargin: '80px 0px', threshold: 0.02 }
    );

    mediaObserver.observe(el);
    revealObserver.observe(el);

    return () => {
      mediaObserver.disconnect();
      revealObserver.disconnect();
    };
  }, [supportsObserver]);

  return (
    <article
      ref={tileRef}
      className={`group border-b border-[var(--border-hairline)] pb-5 transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
        isRevealed ? 'translate-y-0 opacity-100' : 'translate-y-4 opacity-0'
      }`}
    >
      <button
        type="button"
        onClick={() => onOpenPhoto(photo, allPhotos)}
        className="relative block w-full cursor-pointer overflow-hidden rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D4A359]"
      >
        {shouldRenderMedia ? (
          <ArchivalMedia
            photo={photo}
            naturalAspect
            imgLoading="lazy"
            imgClassName="transition-transform duration-500 ease-out group-hover:scale-[1.03]"
          />
        ) : (
          <div
            aria-hidden="true"
            className={`w-full animate-pulse bg-[var(--bg-surface)] ${getPlaceholderAspectClass(
              photo
            )}`}
          />
        )}

        <div className="pointer-events-none absolute top-3 right-3 flex items-center gap-1.5 rounded-sm bg-black/75 px-2.5 py-1 font-mono text-[11px] text-[#F5F2EB] backdrop-blur-sm">
          {photo.downloadPermitted ? (
            <>
              <Download className="h-3 w-3 text-[var(--accent-gold)]" />
              <span>Permitted</span>
            </>
          ) : (
            <>
              <Lock className="h-3 w-3 text-[var(--text-secondary)]" />
              <span>View Only</span>
            </>
          )}
        </div>
      </button>

      <div className="mt-3.5 flex items-baseline justify-between gap-3">
        <h2 className="font-serif text-xl font-medium text-[var(--text-primary)] transition-colors group-hover:text-[var(--accent-gold)]">
          <button
            type="button"
            onClick={() => onOpenPhoto(photo, allPhotos)}
            className="cursor-pointer text-left"
          >
            {photo.title}
          </button>
        </h2>
        <span className="shrink-0 font-mono text-xs text-[var(--text-secondary)] tabular-nums">
          {photo.accessionNo}
        </span>
      </div>

      {showCaption && (
        <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[var(--text-secondary)]">
          {photo.caption}
        </p>
      )}

      <p className="mt-2.5 text-xs text-[var(--text-secondary)]/90">
        <span>{categoryName}</span>
        <span className="mx-1.5" aria-hidden="true">
          ·
        </span>
        <span>{albumTitle}</span>
        <span className="mx-1.5" aria-hidden="true">
          ·
        </span>
        <span className="font-mono tabular-nums">{photo.capturedDate}</span>
      </p>
    </article>
  );
}

interface WaterfallGalleryGridProps {
  photos: Photograph[];
  resetKey?: string;
  showCaption?: boolean;
  onOpenPhoto: (photo: Photograph, list: Photograph[]) => void;
  onVisibleCountChange?: (visibleCount: number) => void;
}

export function WaterfallGalleryGrid({
  photos,
  resetKey = '',
  showCaption = true,
  onOpenPhoto,
  onVisibleCountChange,
}: WaterfallGalleryGridProps) {
  const { getCategoryById, getAlbumById } = useArchive();
  const [columnCount, setColumnCount] = useState<number>(() =>
    getResponsiveColumnCount()
  );
  const [visibleCount, setVisibleCount] = useState<number>(INITIAL_BATCH_SIZE);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleResize = () => {
      const next = getResponsiveColumnCount();
      setColumnCount((prev) => (prev === next ? prev : next));
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    setVisibleCount(INITIAL_BATCH_SIZE);
  }, [resetKey]);

  const effectiveVisibleCount = Math.min(visibleCount, photos.length);

  useEffect(() => {
    onVisibleCountChange?.(effectiveVisibleCount);
  }, [effectiveVisibleCount, onVisibleCountChange]);

  const hasMore = effectiveVisibleCount < photos.length;

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasMore) return;
    if (typeof window === 'undefined' || !('IntersectionObserver' in window)) {
      setVisibleCount(photos.length);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleCount((prev) =>
            Math.min(photos.length, prev + SCROLL_BATCH_SIZE)
          );
        }
      },
      { rootMargin: '450px 0px', threshold: 0.01 }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, photos.length, effectiveVisibleCount]);

  const visiblePhotos = useMemo(
    () => photos.slice(0, effectiveVisibleCount),
    [photos, effectiveVisibleCount]
  );

  // Distribute items across shortest columns so appended batches on scroll
  // never shift already-rendered photographs into different columns.
  const waterfallColumns = useMemo(() => {
    const cols = Array.from({ length: columnCount }, () => [] as Photograph[]);
    const colHeights = new Array<number>(columnCount).fill(0);

    for (const photo of visiblePhotos) {
      let shortestIdx = 0;
      for (let i = 1; i < columnCount; i++) {
        if (colHeights[i] < colHeights[shortestIdx]) {
          shortestIdx = i;
        }
      }
      cols[shortestIdx].push(photo);
      colHeights[shortestIdx] += getAspectWeight(photo) + (showCaption ? 0.48 : 0.34);
    }

    return cols;
  }, [visiblePhotos, columnCount, showCaption]);

  return (
    <div>
      <div
        className={`mt-10 grid items-start gap-7 ${
          columnCount === 3
            ? 'grid-cols-3'
            : columnCount === 2
            ? 'grid-cols-2'
            : 'grid-cols-1'
        }`}
      >
        {waterfallColumns.map((columnPhotos, colIdx) => (
          <div key={colIdx} className="flex flex-col gap-7">
            {columnPhotos.map((photo) => {
              const category = getCategoryById(photo.categoryId);
              const album = getAlbumById(photo.albumId);

              return (
                <WaterfallTile
                  key={photo.id}
                  photo={photo}
                  allPhotos={photos}
                  categoryName={category?.name ?? 'Archive'}
                  albumTitle={album?.title ?? 'Campus Collection'}
                  showCaption={showCaption}
                  onOpenPhoto={onOpenPhoto}
                />
              );
            })}
          </div>
        ))}
      </div>

      {/* Automatic Scroll Sentinel */}
      <div ref={sentinelRef} className="mt-10 flex flex-col items-center py-4">
        {hasMore ? (
          <p className="font-mono text-xs text-[var(--text-secondary)] tabular-nums">
            Scrolling loads more plates automatically ({effectiveVisibleCount} of{' '}
            {photos.length})
          </p>
        ) : (
          photos.length > INITIAL_BATCH_SIZE && (
            <p className="font-mono text-xs text-[var(--text-secondary)] tabular-nums">
              All {photos.length} plates rendered
            </p>
          )
        )}
      </div>
    </div>
  );
}
