import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  FolderOpen,
  RefreshCw,
  Shield,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useArchive } from '../context/ArchiveContext';
import { Album, Photograph } from '../types/archive';
import { ArchivalMedia } from './ArchivalMedia';
import { WaterfallGalleryGrid } from './WaterfallGalleryGrid';

interface AlbumsPageProps {
  selectedAlbumId: string | null;
  onSelectAlbum: (album: Album | null) => void;
  onOpenPhoto: (photo: Photograph, list: Photograph[]) => void;
}

export function AlbumsPage({
  selectedAlbumId,
  onSelectAlbum,
  onOpenPhoto,
}: AlbumsPageProps) {
  const {
    isLoading,
    dbError,
    ensureArchiveLoaded,
    retryConnection,
    categories,
    albums,
    getCategoryById,
    getAlbumPublicPhotos,
    getAlbumCoverPhoto,
  } = useArchive();

  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  useEffect(() => {
    void ensureArchiveLoaded();
  }, [ensureArchiveLoaded]);

  const activeAlbum = useMemo(
    () => albums.find((a) => a.id === selectedAlbumId) ?? null,
    [albums, selectedAlbumId]
  );

  const visibleAlbums = useMemo(() => {
    if (categoryFilter === 'all') return albums;
    return albums.filter((a) => a.categoryId === categoryFilter);
  }, [albums, categoryFilter]);

  if (activeAlbum) {
    const albumPhotos = getAlbumPublicPhotos(activeAlbum.id);
    const category = getCategoryById(activeAlbum.categoryId);

    return (
      <div className="bg-[var(--bg-canvas)] text-[var(--text-primary)]">
        <div className="mx-auto max-w-[1440px] px-6 py-14 lg:px-12 lg:py-16">
          <button
            type="button"
            onClick={() => onSelectAlbum(null)}
            className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium tracking-wide text-[var(--accent-gold)] transition-colors hover:text-[#E2B46A]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to All Event Albums</span>
          </button>

          <div className="mt-8 grid grid-cols-1 gap-8 border-b border-[var(--border-hairline)] pb-10 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--accent-gold)]">
                <span>{category?.name ?? 'Event Monograph'}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{activeAlbum.eventDate}</span>
                <span aria-hidden="true">·</span>
                <span>{activeAlbum.location}</span>
                {activeAlbum.isPrivate && (
                  <span className="inline-flex items-center gap-1 rounded-sm border border-[#D4A359]/40 bg-[#D4A359]/10 px-2 py-0.5 font-mono text-[10px] uppercase">
                    <Shield className="h-3 w-3" />
                    Private Album
                  </span>
                )}
              </div>
              <h1 className="mt-3 font-serif text-4xl font-medium text-[var(--text-primary)] sm:text-5xl">
                {activeAlbum.title}
              </h1>
              <p className="mt-4 max-w-2xl text-base leading-relaxed text-[var(--text-primary)]/85">
                {activeAlbum.description}
              </p>
            </div>

            <div className="flex flex-col justify-between rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 lg:col-span-5">
              <div>
                <p className="text-xs font-medium tracking-widest text-[var(--accent-gold)] uppercase">
                  Curatorial Note
                </p>
                <p className="mt-2.5 text-sm leading-relaxed text-[var(--text-secondary)]">
                  {activeAlbum.curatorialNote || 'No curatorial note recorded for this event album.'}
                </p>
              </div>
              <p className="mt-5 border-t border-[var(--border-hairline)] pt-4 font-mono text-xs text-[var(--text-primary)] tabular-nums">
                {albumPhotos.length} published{' '}
                {albumPhotos.length === 1 ? 'photograph' : 'photographs'} in this
                album
              </p>
            </div>
          </div>

          {albumPhotos.length === 0 ? (
            <div className="mt-12 rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-6 py-16 text-center text-sm text-[var(--text-secondary)]">
              No approved and published photographs are currently visible in this album.
            </div>
          ) : (
            <WaterfallGalleryGrid
              photos={albumPhotos}
              resetKey={activeAlbum.id}
              showCaption={false}
              onOpenPhoto={onOpenPhoto}
            />
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <div className="mx-auto max-w-[1440px] px-6 py-14 lg:px-12 lg:py-16">
        <div className="flex flex-col justify-between gap-6 border-b border-[var(--border-hairline)] pb-8 lg:flex-row lg:items-end">
          <div>
            <p className="text-xs font-medium tracking-[0.2em] text-[var(--accent-gold)] uppercase">
              Event Collections
            </p>
            <h1 className="mt-2 font-serif text-4xl font-medium text-[var(--text-primary)] sm:text-5xl">
              School Event Albums
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[var(--text-secondary)]">
              Separate archival monographs organized around Kendriya Vidyalaya Dahod
              events, gatherings, and seasonal campus studies.
            </p>
          </div>
          <p className="shrink-0 font-mono text-xs text-[var(--text-secondary)] tabular-nums">
            {visibleAlbums.length} {visibleAlbums.length === 1 ? 'album' : 'albums'}
          </p>
        </div>

        {/* Category Filter Tabs */}
        <div className="mt-8 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`cursor-pointer whitespace-nowrap shrink-0 rounded-sm px-3.5 py-2 text-xs font-medium transition-colors ${
              categoryFilter === 'all'
                ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]'
                : 'border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]/85 hover:border-[#D4A359]/60'
            }`}
          >
            All Categories
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategoryFilter(cat.id)}
              className={`cursor-pointer whitespace-nowrap shrink-0 rounded-sm px-3.5 py-2 text-xs font-medium transition-colors ${
                categoryFilter === cat.id
                  ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]'
                  : 'border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]/85 hover:border-[#D4A359]/60'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>

        {dbError && albums.length > 0 && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-sm border border-amber-500/35 bg-[var(--bg-surface)] px-4 py-3 text-xs text-[var(--text-secondary)]">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
              <span>
                Showing saved school event albums while live Firebase sync is paused
                due to daily quota.
              </span>
            </div>
            <button
              type="button"
              onClick={retryConnection}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-sm border border-[var(--border-hairline)] px-3 py-1 font-mono text-[11px] text-[var(--accent-gold)] uppercase hover:border-[#D4A359]"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Retry Sync</span>
            </button>
          </div>
        )}

        {dbError && albums.length === 0 ? (
          <div className="mt-12 rounded-sm border border-amber-500/40 bg-[var(--bg-surface)] px-6 py-14 text-center">
            <AlertTriangle className="mx-auto h-7 w-7 text-amber-400" />
            <p className="mt-4 font-serif text-2xl text-[var(--text-primary)]">
              Archive Temporarily Unavailable
            </p>
            <p className="mx-auto mt-2 max-w-lg text-sm text-[var(--text-secondary)]">
              {dbError}
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={retryConnection}
                className="inline-flex cursor-pointer items-center gap-2 rounded-sm bg-[#D4A359] px-5 py-2.5 text-xs font-semibold text-[#0B0A09] hover:bg-[#E2B46A]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Retry Connection</span>
              </button>
            </div>
          </div>
        ) : isLoading && albums.length === 0 ? (
          <div className="mt-10 grid grid-cols-1 gap-10 md:grid-cols-2">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="animate-pulse border-b border-[var(--border-hairline)] pb-8"
              >
                <div className="aspect-[16/10] w-full rounded-sm bg-[var(--bg-surface)]" />
                <div className="mt-4 h-6 w-1/2 rounded-sm bg-[var(--bg-surface)]" />
                <div className="mt-2 h-4 w-full rounded-sm bg-[var(--bg-surface)]" />
              </div>
            ))}
          </div>
        ) : albums.length === 0 ? (
          <div className="mt-12 rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-6 py-20 text-center">
            <FolderOpen
              className="mx-auto h-8 w-8 text-[var(--accent-gold)]/70"
              strokeWidth={1.5}
            />
            <p className="mt-4 font-serif text-2xl text-[var(--text-primary)]">
              No Event Albums Created Yet
            </p>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[var(--text-secondary)]">
              The album ledger is currently empty. When archive administrators create
              public school event albums, they will appear here automatically.
            </p>
          </div>
        ) : visibleAlbums.length === 0 ? (
          <div className="mt-12 rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-6 py-16 text-center">
            <p className="font-serif text-2xl text-[var(--text-primary)]">
              No albums in this category yet
            </p>
            <p className="mt-2 text-sm text-[var(--text-secondary)]">
              Select another category or view all school event albums.
            </p>
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className="mt-6 cursor-pointer rounded-sm bg-[#D4A359] px-5 py-2.5 text-xs font-semibold text-[#0B0A09]"
            >
              Show All Albums
            </button>
          </div>
        ) : (
          <div className="mt-10 grid grid-cols-1 gap-10 md:grid-cols-2">
            {visibleAlbums.map((album) => {
              const cover = getAlbumCoverPhoto(album);
              const count = getAlbumPublicPhotos(album.id).length;
              const category = getCategoryById(album.categoryId);

              return (
                <article
                  key={album.id}
                  className="group flex flex-col border-b border-[var(--border-hairline)] pb-8"
                >
                  <button
                    type="button"
                    onClick={() => onSelectAlbum(album)}
                    className="relative block aspect-[16/10] w-full cursor-pointer overflow-hidden rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D4A359]"
                  >
                    {cover ? (
                      <ArchivalMedia
                        photo={cover}
                        imgClassName="transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-sm text-[var(--text-secondary)]">
                        No published cover photograph yet
                      </div>
                    )}
                    {album.isPrivate && (
                      <div className="pointer-events-none absolute top-3 left-3 flex items-center gap-1.5 rounded-sm bg-black/80 px-2.5 py-1 font-mono text-[10px] text-[#D4A359] uppercase backdrop-blur-sm">
                        <Shield className="h-3 w-3" />
                        <span>Private Album</span>
                      </div>
                    )}
                  </button>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                    <div>
                      <span>{category?.name ?? 'Event'}</span>
                      <span className="mx-1.5" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-mono tabular-nums">{album.eventDate}</span>
                      <span className="mx-1.5" aria-hidden="true">
                        ·
                      </span>
                      <span>{album.location}</span>
                    </div>
                    <span className="font-mono text-[var(--accent-gold)] tabular-nums">
                      {count} {count === 1 ? 'photograph' : 'photographs'}
                    </span>
                  </div>

                  <h2 className="mt-2 font-serif text-3xl font-medium text-[var(--text-primary)] transition-colors group-hover:text-[var(--accent-gold)]">
                    <button
                      type="button"
                      onClick={() => onSelectAlbum(album)}
                      className="cursor-pointer text-left"
                    >
                      {album.title}
                    </button>
                  </h2>

                  <p className="mt-2.5 text-sm leading-relaxed text-[var(--text-secondary)]">
                    {album.description}
                  </p>

                  <div className="mt-4">
                    <button
                      type="button"
                      onClick={() => onSelectAlbum(album)}
                      className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium tracking-wide text-[var(--text-primary)] transition-colors hover:text-[var(--accent-gold)]"
                    >
                      <span>Open Album Collection</span>
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
