import {
  AlertTriangle,
  Camera,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useArchive } from '../context/ArchiveContext';
import { Photograph } from '../types/archive';
import { WaterfallGalleryGrid } from './WaterfallGalleryGrid';

interface GalleryPageProps {
  initialCategoryId?: string;
  initialAlbumId?: string;
  onOpenPhoto: (photo: Photograph, list: Photograph[]) => void;
}

export function GalleryPage({
  initialCategoryId = 'all',
  initialAlbumId = 'all',
  onOpenPhoto,
}: GalleryPageProps) {
  const {
    isLoading,
    dbError,
    ensureArchiveLoaded,
    retryConnection,
    categories,
    albums,
    publicPhotographs,
    getCategoryById,
    getAlbumById,
  } = useArchive();

  const [categoryFilter, setCategoryFilter] = useState<string>(initialCategoryId);
  const [albumFilter, setAlbumFilter] = useState<string>(initialAlbumId);
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(0);

  useEffect(() => {
    void ensureArchiveLoaded();
  }, [ensureArchiveLoaded]);

  useEffect(() => {
    setCategoryFilter(initialCategoryId);
  }, [initialCategoryId]);

  useEffect(() => {
    setAlbumFilter(initialAlbumId);
  }, [initialAlbumId]);

  const filteredPhotos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return publicPhotographs.filter((photo) => {
      if (categoryFilter !== 'all' && photo.categoryId !== categoryFilter) {
        return false;
      }
      if (albumFilter !== 'all' && photo.albumId !== albumFilter) {
        return false;
      }
      if (q) {
        const album = getAlbumById(photo.albumId);
        const category = getCategoryById(photo.categoryId);
        const haystack = [
          photo.title,
          photo.caption,
          photo.photographer,
          photo.accessionNo,
          album?.title ?? '',
          category?.name ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [
    publicPhotographs,
    categoryFilter,
    albumFilter,
    searchQuery,
    getAlbumById,
    getCategoryById,
  ]);

  const hasActiveFilter =
    categoryFilter !== 'all' || albumFilter !== 'all' || searchQuery.trim() !== '';

  const resetFilters = () => {
    setCategoryFilter('all');
    setAlbumFilter('all');
    setSearchQuery('');
  };

  return (
    <div className="bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <div className="mx-auto max-w-[1440px] px-6 py-14 lg:px-12 lg:py-16">
        {/* Header */}
        <div className="flex flex-col justify-between gap-6 border-b border-[var(--border-hairline)] pb-8 lg:flex-row lg:items-end">
          <div>
            <p className="text-xs font-medium tracking-[0.2em] text-[var(--accent-gold)] uppercase">
              Approved Collection
            </p>
            <h1 className="mt-2 font-serif text-4xl font-medium text-[var(--text-primary)] sm:text-5xl">
              Photography Gallery
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[var(--text-secondary)]">
              Browse every curator-approved and published photograph across Kendriya
              Vidyalaya Dahod events. Filter by category, school event, or search by
              caption, photographer, or accession plate.
            </p>
          </div>

          <p className="shrink-0 font-mono text-xs text-[var(--text-secondary)] tabular-nums">
            Showing {Math.min(visibleCount, filteredPhotos.length)} of{' '}
            {filteredPhotos.length} published{' '}
            {filteredPhotos.length === 1 ? 'plate' : 'plates'}
          </p>
        </div>

        {/* Filter & Search Bar */}
        <div className="mt-8 space-y-5">
          {/* Category Filter Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`cursor-pointer whitespace-nowrap shrink-0 rounded-sm px-3.5 py-2 text-xs font-medium transition-colors duration-150 ${
                categoryFilter === 'all'
                  ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]'
                  : 'border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]/85 hover:border-[#D4A359]/60 hover:text-[var(--text-primary)]'
              }`}
            >
              All Categories
            </button>

            {categories.map((cat) => {
              const isSelected = categoryFilter === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`cursor-pointer whitespace-nowrap shrink-0 rounded-sm px-3.5 py-2 text-xs font-medium transition-colors duration-150 ${
                    isSelected
                      ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]'
                      : 'border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]/85 hover:border-[#D4A359]/60 hover:text-[var(--text-primary)]'
                  }`}
                >
                  {cat.name}
                </button>
              );
            })}
          </div>

          {/* Search & Event Selector Row */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
            <div className="relative md:col-span-6">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]"
              />
              <input
                type="search"
                aria-label="Search photographs"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by title, caption, photographer, or accession ID..."
                className="w-full rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-surface)] py-2.5 pr-10 pl-10 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/60 focus:border-[#D4A359] focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearchQuery('')}
                  className="absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="md:col-span-4">
              <select
                aria-label="Filter by school event album"
                value={albumFilter}
                onChange={(e) => setAlbumFilter(e.target.value)}
                className="w-full rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] focus:border-[#D4A359] focus:outline-none"
              >
                <option value="all">All School Events</option>
                {albums.map((album) => (
                  <option key={album.id} value={album.id}>
                    {album.title} ({album.eventDate})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center md:col-span-2">
              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="w-full cursor-pointer rounded-sm border border-[var(--border-hairline)] px-4 py-2.5 text-xs font-medium text-[var(--accent-gold)] transition-colors hover:border-[#D4A359] hover:bg-[var(--bg-surface)]"
                >
                  Reset Filters
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Non-blocking notice when saved photographs are shown during quota limit */}
        {dbError && publicPhotographs.length > 0 && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-sm border border-amber-500/35 bg-[var(--bg-surface)] px-4 py-3 text-xs text-[var(--text-secondary)]">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
              <span>
                Showing saved archive photographs while live Firebase sync is paused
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

        {/* Loading, Error, Empty, or Grid State */}
        {dbError && publicPhotographs.length === 0 ? (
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
        ) : isLoading && publicPhotographs.length === 0 ? (
          <div className="mt-10 grid grid-cols-1 gap-7 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="animate-pulse border-b border-[var(--border-hairline)] pb-5"
              >
                <div className="aspect-[4/3] w-full rounded-sm bg-[var(--bg-surface)]" />
                <div className="mt-4 h-5 w-2/3 rounded-sm bg-[var(--bg-surface)]" />
                <div className="mt-2 h-3 w-full rounded-sm bg-[var(--bg-surface)]" />
              </div>
            ))}
          </div>
        ) : publicPhotographs.length === 0 ? (
          <div className="mt-12 rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-6 py-20 text-center">
            <Camera
              className="mx-auto h-8 w-8 text-[var(--accent-gold)]/70"
              strokeWidth={1.5}
            />
            <p className="mt-4 font-serif text-2xl text-[var(--text-primary)]">
              The Archive Gallery Is Currently Empty
            </p>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[var(--text-secondary)]">
              No approved and published photographs have been recorded in the database
              yet. Once an archive curator uploads and publishes photographs, they will
              appear here automatically.
            </p>
          </div>
        ) : filteredPhotos.length === 0 ? (
          <div className="mt-12 rounded-sm border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-6 py-16 text-center">
            <p className="font-serif text-2xl text-[var(--text-primary)]">
              No published photographs match your filters
            </p>
            <p className="mx-auto mt-2 max-w-md text-sm text-[var(--text-secondary)]">
              Try clearing your search query or selecting another category or event
              album.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="mt-6 cursor-pointer rounded-sm bg-[#D4A359] px-5 py-2.5 text-xs font-semibold text-[#0B0A09] transition-colors hover:bg-[#E2B46A]"
            >
              Show All Published Plates
            </button>
          </div>
        ) : (
          <WaterfallGalleryGrid
            photos={filteredPhotos}
            resetKey={`${categoryFilter}::${albumFilter}::${searchQuery}`}
            onOpenPhoto={onOpenPhoto}
            onVisibleCountChange={setVisibleCount}
          />
        )}
      </div>
    </div>
  );
}
