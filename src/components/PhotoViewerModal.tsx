import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Lock,
  LogIn,
  Share2,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useArchive } from '../context/ArchiveContext';
import { Album, isVideoMedia, Photograph, RequestType } from '../types/archive';
import { parseChunkedFirestoreVideoUrl, resolveMediaUrl } from '../utils/videoMedia';
import { ArchivalMedia } from './ArchivalMedia';

function inferDownloadExtension(url: string, isVideo: boolean): string {
  const trimmed = url.trim().toLowerCase();
  const parsedChunk = parseChunkedFirestoreVideoUrl(trimmed);
  if (parsedChunk) {
    return parsedChunk.ext;
  }
  if (trimmed.startsWith('data:video/webm')) return 'webm';
  if (trimmed.startsWith('data:video/quicktime')) return 'mov';
  if (trimmed.startsWith('data:video/x-m4v') || trimmed.startsWith('data:video/m4v')) {
    return 'm4v';
  }
  if (trimmed.startsWith('data:video/mp4')) return 'mp4';
  if (trimmed.startsWith('data:image/png')) return 'png';
  if (trimmed.startsWith('data:image/webp')) return 'webp';
  if (trimmed.startsWith('data:image/jpeg')) return 'jpg';

  const clean = trimmed.split('?')[0].split('#')[0];
  if (isVideo) {
    if (clean.endsWith('.webm')) return 'webm';
    if (clean.endsWith('.mov')) return 'mov';
    if (clean.endsWith('.m4v')) return 'm4v';
    return 'mp4';
  }
  if (clean.endsWith('.png')) return 'png';
  if (clean.endsWith('.webp')) return 'webp';
  return 'jpg';
}

interface PhotoViewerModalProps {
  photos: Photograph[];
  activeIndex: number;
  onChangeIndex: (index: number) => void;
  onClose: () => void;
  onJumpToAlbum: (album: Album) => void;
  onRequestAction: (photoId: string, defaultType?: RequestType) => void;
}

export function PhotoViewerModal({
  photos,
  activeIndex,
  onChangeIndex,
  onClose,
  onJumpToAlbum,
  onRequestAction,
}: PhotoViewerModalProps) {
  const {
    user,
    isAuthorizedViewer,
    authError,
    signInWithGoogle,
    signOutUser,
    getAlbumById,
    getCategoryById,
  } = useArchive();
  const [downloadNotice, setDownloadNotice] = useState(false);
  const [shareNotice, setShareNotice] = useState<'idle' | 'copied' | 'shared'>('idle');
  const [shareError, setShareError] = useState('');

  const photo = photos[activeIndex];

  useEffect(() => {
    setDownloadNotice(false);
    setShareNotice('idle');
    setShareError('');
  }, [activeIndex, photo?.id]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowLeft' && photos.length > 1) {
        onChangeIndex((activeIndex - 1 + photos.length) % photos.length);
      } else if (e.key === 'ArrowRight' && photos.length > 1) {
        onChangeIndex((activeIndex + 1) % photos.length);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [activeIndex, photos.length, onChangeIndex, onClose]);

  if (!photo) return null;

  const isVideo = isVideoMedia(photo);
  const album = getAlbumById(photo.albumId);
  const category = getCategoryById(photo.categoryId);

  const handlePrev = () => {
    if (photos.length <= 1) return;
    onChangeIndex((activeIndex - 1 + photos.length) % photos.length);
  };

  const handleNext = () => {
    if (photos.length <= 1) return;
    onChangeIndex((activeIndex + 1) % photos.length);
  };

  const handleShare = async () => {
    if (!isAuthorizedViewer || photo.albumIsPrivate) return;
    setShareError('');
    const shareUrl = `${window.location.origin}/?media=${encodeURIComponent(photo.id)}`;
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({
          title: `${photo.title} (${photo.accessionNo}) — KV Dahod Archive`,
          text: photo.caption,
          url: shareUrl,
        });
        setShareNotice('shared');
        return;
      }
      await navigator.clipboard.writeText(shareUrl);
      setShareNotice('copied');
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      try {
        await navigator.clipboard.writeText(shareUrl);
        setShareNotice('copied');
      } catch {
        setShareError('Unable to copy share link in this browser.');
      }
    }
  };

  const handleDownload = async () => {
    if (!isAuthorizedViewer || !photo.downloadPermitted || !photo.imageUrl) return;
    const ext = inferDownloadExtension(photo.imageUrl, isVideo);

    try {
      const downloadableUrl = await resolveMediaUrl(photo.imageUrl);
      const response = await fetch(downloadableUrl);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${photo.accessionNo}.${ext}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      setDownloadNotice(true);
    } catch {
      if (photo.imageUrl.startsWith('https://') || photo.imageUrl.startsWith('/')) {
        const link = document.createElement('a');
        link.href = photo.imageUrl;
        link.download = `${photo.accessionNo}.${ext}`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setDownloadNotice(true);
      }
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${isVideo ? 'Video' : 'Photograph'} viewer: ${photo.title}`}
      className="fixed inset-0 z-50 flex flex-col bg-[#070605]/96 text-[#F4EFE6] backdrop-blur-md"
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between border-b border-[rgba(244,239,230,0.1)] px-5 py-3.5 lg:px-8">
        <div className="flex items-center gap-4 font-mono text-xs text-[#A89F91] tabular-nums">
          <span className="text-[#D4A359]">{photo.accessionNo}</span>
          <span aria-hidden="true">/</span>
          <span>
            {String(activeIndex + 1).padStart(2, '0')} of{' '}
            {String(photos.length).padStart(2, '0')}
          </span>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close photo viewer"
          className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-sm border border-[rgba(244,239,230,0.16)] px-3.5 py-1.5 text-xs font-medium text-[#F4EFE6] transition-colors hover:border-[#D4A359] hover:text-[#D4A359]"
        >
          <span>Close</span>
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Main Content */}
      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-12">
        {/* Stage */}
        <div className="relative flex items-center justify-center bg-[#070605] p-6 lg:col-span-8 lg:p-10">
          {photos.length > 1 && (
            <button
              type="button"
              onClick={handlePrev}
              aria-label="Previous photograph"
              className="absolute top-1/2 left-4 z-10 flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-sm border border-[rgba(244,239,230,0.18)] bg-[#0B0A09]/85 text-[#F4EFE6] transition-colors hover:border-[#D4A359] hover:text-[#D4A359]"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
          )}

          <div
            id="viewer-stage-frame"
            className={`relative max-h-[68vh] w-full overflow-hidden rounded-sm border border-[rgba(244,239,230,0.12)] bg-[#141210] ${
              photo.aspectRatio === '3:4'
                ? 'max-w-md aspect-[3/4]'
                : photo.aspectRatio === '16:9'
                ? 'max-w-4xl aspect-[16/9]'
                : 'max-w-3xl aspect-[4/3]'
            }`}
          >
            <ArchivalMedia photo={photo} mode="player" />
          </div>

          {photos.length > 1 && (
            <button
              type="button"
              onClick={handleNext}
              aria-label="Next photograph"
              className="absolute top-1/2 right-4 z-10 flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-sm border border-[rgba(244,239,230,0.18)] bg-[#0B0A09]/85 text-[#F4EFE6] transition-colors hover:border-[#D4A359] hover:text-[#D4A359]"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          )}
        </div>

        {/* Archival Details Rail */}
        <aside className="flex flex-col justify-between border-t border-[rgba(244,239,230,0.1)] bg-[#110F0E] p-6 lg:col-span-4 lg:border-t-0 lg:border-l lg:p-8">
          <div>
            <p className="text-xs text-[#D4A359]">
              {category?.name ?? 'Archival Plate'}
            </p>
            <h2 className="mt-2 font-serif text-3xl font-medium text-[#F4EFE6]">
              {photo.title}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#D8D0C5]">
              {photo.caption}
            </p>

            {/* Metadata Grid */}
            <dl className="mt-7 divide-y divide-[rgba(244,239,230,0.08)] border-y border-[rgba(244,239,230,0.08)] text-xs">
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-[#A89F91]">Album</dt>
                <dd className="text-right">
                  {album ? (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onJumpToAlbum(album);
                      }}
                      className="cursor-pointer font-medium text-[#D4A359] underline-offset-4 hover:underline"
                    >
                      {album.title}
                    </button>
                  ) : (
                    <span className="text-[#F4EFE6]">Archive Collection</span>
                  )}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-[#A89F91]">Captured</dt>
                <dd className="font-mono text-[#F4EFE6] tabular-nums">
                  {photo.capturedDate}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-[#A89F91]">Photographer</dt>
                <dd className="text-right text-[#F4EFE6]">{photo.photographer}</dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-[#A89F91]">Camera Notes</dt>
                <dd className="font-mono text-right text-[#F4EFE6] tabular-nums">
                  {photo.cameraSpecs || 'Not recorded'}
                </dd>
              </div>
            </dl>

            {/* Share & Download Gate */}
            <div className="mt-6 space-y-4 rounded-sm border border-[rgba(244,239,230,0.12)] bg-[#181513] p-5">
              {!isAuthorizedViewer ? (
                <div className="space-y-3.5">
                  <div className="flex items-start gap-2.5">
                    <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#D4A359]" />
                    <div>
                      <p className="text-xs font-semibold text-[#F4EFE6]">
                        Authorized Viewers Only · Share &amp; Download
                      </p>
                      {!user ? (
                        <p className="mt-1 text-xs leading-relaxed text-[#A89F91]">
                          Sign in with an authorized Google account to share direct
                          archive links or download permitted media.
                        </p>
                      ) : (
                        <p className="mt-1 text-xs leading-relaxed text-[#A89F91]">
                          Signed in as{' '}
                          <span className="font-mono text-[#F4EFE6]">
                            {user.email}
                          </span>
                          . This account is view-only until authorized in the archive
                          viewer registry.
                        </p>
                      )}
                    </div>
                  </div>

                  {!user ? (
                    <button
                      type="button"
                      onClick={() => void signInWithGoogle()}
                      className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-sm bg-[#D4A359] px-4 py-2.5 text-xs font-semibold text-[#0B0A09] transition-colors hover:bg-[#E2B46A]"
                    >
                      <LogIn className="h-4 w-4" />
                      <span>Viewer Sign In with Google</span>
                    </button>
                  ) : (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={() => onRequestAction(photo.id, 'download_permission')}
                        className="inline-flex cursor-pointer items-center justify-center rounded-sm bg-[#D4A359] px-3 py-2 text-xs font-semibold text-[#0B0A09] transition-colors hover:bg-[#E2B46A]"
                      >
                        Request Viewer Access
                      </button>
                      <button
                        type="button"
                        onClick={() => void signOutUser()}
                        className="inline-flex cursor-pointer items-center justify-center rounded-sm border border-[rgba(244,239,230,0.18)] px-3 py-2 text-xs font-medium text-[#F4EFE6] transition-colors hover:border-[#D4A359]"
                      >
                        Switch Account
                      </button>
                    </div>
                  )}

                  {authError && (
                    <p className="text-xs text-amber-400">{authError}</p>
                  )}
                </div>
              ) : (
                <>
                  {/* Authorized Viewer Badge & Share */}
                  <div>
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#D4A359]">
                      <ShieldCheck className="h-4 w-4 shrink-0" />
                      <span>Authorized Viewer Access</span>
                    </div>

                    {photo.albumIsPrivate ? (
                      <p className="mt-2 text-xs leading-relaxed text-[#A89F91]">
                        This item belongs to a private album and cannot be shared
                        via a public link.
                      </p>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleShare()}
                        className="mt-3 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-sm border border-[rgba(244,239,230,0.2)] bg-[#110F0E] px-4 py-2.5 text-xs font-semibold text-[#F4EFE6] transition-colors hover:border-[#D4A359] hover:text-[#D4A359]"
                      >
                        {shareNotice !== 'idle' ? (
                          <>
                            <Check className="h-4 w-4 text-[#D4A359]" />
                            <span>
                              {shareNotice === 'shared' ? 'Shared' : 'Link Copied'}
                            </span>
                          </>
                        ) : (
                          <>
                            <Share2 className="h-4 w-4" />
                            <span>{isVideo ? 'Share Video' : 'Share Photograph'}</span>
                          </>
                        )}
                      </button>
                    )}

                    {shareError && (
                      <p className="mt-2 text-xs text-amber-400">{shareError}</p>
                    )}
                  </div>

                  {/* Download Section (respects per-item downloadPermitted) */}
                  <div className="border-t border-[rgba(244,239,230,0.08)] pt-4">
                    {photo.downloadPermitted ? (
                      <>
                        <div className="flex items-start gap-2.5">
                          <Download className="mt-0.5 h-4 w-4 shrink-0 text-[#D4A359]" />
                          <div>
                            <p className="text-xs font-semibold text-[#F4EFE6]">
                              Download Permitted · Archival Copy
                            </p>
                            <p className="mt-1 text-xs leading-relaxed text-[#A89F91]">
                              Contributor consent allows downloading this plate for
                              personal and alumni keepsakes.
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDownload()}
                          className="mt-3 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-sm bg-[#D4A359] px-4 py-2.5 text-xs font-semibold text-[#0B0A09] transition-colors hover:bg-[#E2B46A]"
                        >
                          {downloadNotice ? (
                            <>
                              <Check className="h-4 w-4" />
                              <span>Download Started</span>
                            </>
                          ) : (
                            <>
                              <Download className="h-4 w-4" />
                              <span>{isVideo ? 'Download Video' : 'Download Photograph'}</span>
                            </>
                          )}
                        </button>
                      </>
                    ) : (
                      <div className="flex items-start gap-2.5">
                        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#A89F91]" />
                        <div>
                          <p className="text-xs font-semibold text-[#F4EFE6]">
                            View Only · Protected by Contributor Privacy
                          </p>
                          <p className="mt-1 text-xs leading-relaxed text-[#A89F91]">
                            Direct downloads are disabled for this frame to respect
                            subject and photographer privacy.
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="mt-8 border-t border-[rgba(244,239,230,0.08)] pt-5">
            <button
              type="button"
              onClick={() => onRequestAction(photo.id, 'correction')}
              className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#A89F91] transition-colors hover:text-[#D4A359]"
            >
              <AlertCircle className="h-3.5 w-3.5" />
              <span>Request caption correction, permission, or removal</span>
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
