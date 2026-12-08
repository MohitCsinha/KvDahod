import { useEffect, useRef, useState } from 'react';
import { AboutPage } from './components/AboutPage';
import { AdminPortalPage } from './components/AdminPortalPage';
import { AlbumsPage } from './components/AlbumsPage';
import { ContactPage } from './components/ContactPage';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Footer } from './components/Footer';
import { GalleryPage } from './components/GalleryPage';
import { HomePage } from './components/HomePage';
import { Navbar } from './components/Navbar';
import { PhotoViewerModal } from './components/PhotoViewerModal';
import { ArchiveProvider, useArchive } from './context/ArchiveContext';
import { Album, PageRoute, Photograph, RequestType } from './types/archive';

function isAdminRouteLocation(): boolean {
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  return (
    path === '/admin' ||
    path === '/admin/' ||
    hash === '#/admin' ||
    hash === '#/admin/'
  );
}

function ArchiveAppShell() {
  const { publicPhotographs, isLoading, ensureArchiveLoaded } = useArchive();
  const [activePage, setActivePage] = useState<PageRoute>(() =>
    isAdminRouteLocation() ? 'admin' : 'home'
  );
  const [galleryCategoryFilter, setGalleryCategoryFilter] = useState('all');
  const [galleryAlbumFilter, setGalleryAlbumFilter] = useState('all');
  const [selectedAlbumId, setSelectedAlbumId] = useState<string | null>(null);
  const [prefilledContactPhotoId, setPrefilledContactPhotoId] = useState<
    string | undefined
  >(undefined);
  const [prefilledContactRequestType, setPrefilledContactRequestType] = useState<
    RequestType | undefined
  >(undefined);

  const [viewerList, setViewerList] = useState<Photograph[]>([]);
  const [viewerIndex, setViewerIndex] = useState<number>(-1);
  const [isDark, setIsDark] = useState(true);

  const [deepLinkMediaId] = useState<string | null>(() =>
    new URLSearchParams(window.location.search).get('media')
  );
  const handledDeepLinkRef = useRef(false);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [isDark]);

  useEffect(() => {
    if (!deepLinkMediaId) return;
    void ensureArchiveLoaded();
  }, [deepLinkMediaId, ensureArchiveLoaded]);

  useEffect(() => {
    if (handledDeepLinkRef.current || !deepLinkMediaId || isLoading) return;
    if (publicPhotographs.length === 0) return;
    handledDeepLinkRef.current = true;
    const matchIndex = publicPhotographs.findIndex((p) => p.id === deepLinkMediaId);
    if (matchIndex >= 0) {
      setViewerList(publicPhotographs);
      setViewerIndex(matchIndex);
    }
  }, [deepLinkMediaId, isLoading, publicPhotographs]);

  useEffect(() => {
    const syncFromUrl = () => {
      if (isAdminRouteLocation()) {
        setActivePage('admin');
      } else {
        setActivePage((prev) => (prev === 'admin' ? 'home' : prev));
      }
    };
    window.addEventListener('popstate', syncFromUrl);
    window.addEventListener('hashchange', syncFromUrl);
    return () => {
      window.removeEventListener('popstate', syncFromUrl);
      window.removeEventListener('hashchange', syncFromUrl);
    };
  }, []);

  const navigateTo = (page: PageRoute) => {
    setActivePage(page);
    if (page === 'admin') {
      if (!isAdminRouteLocation()) {
        window.history.pushState({}, '', '/admin');
      }
    } else if (isAdminRouteLocation()) {
      window.history.pushState({}, '', '/');
    }
    if (page !== 'albums') {
      setSelectedAlbumId(null);
    }
    if (page === 'gallery') {
      setGalleryCategoryFilter('all');
      setGalleryAlbumFilter('all');
    }
    window.scrollTo(0, 0);
  };

  const openGalleryWithFilter = (opts: {
    categoryId?: string;
    albumId?: string;
  }) => {
    setGalleryCategoryFilter(opts.categoryId ?? 'all');
    setGalleryAlbumFilter(opts.albumId ?? 'all');
    setActivePage('gallery');
    if (isAdminRouteLocation()) {
      window.history.pushState({}, '', '/');
    }
    window.scrollTo(0, 0);
  };

  const openAlbumDetail = (album: Album | null) => {
    setSelectedAlbumId(album ? album.id : null);
    setActivePage('albums');
    if (isAdminRouteLocation()) {
      window.history.pushState({}, '', '/');
    }
    window.scrollTo(0, 0);
  };

  const openPhotoViewer = (photo: Photograph, list: Photograph[]) => {
    const idx = list.findIndex((p) => p.id === photo.id);
    setViewerList(list);
    setViewerIndex(idx >= 0 ? idx : 0);
  };

  const closePhotoViewer = () => {
    setViewerIndex(-1);
    const params = new URLSearchParams(window.location.search);
    if (params.has('media')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  };

  const handleRequestActionFromViewer = (
    photoId: string,
    defaultType?: RequestType
  ) => {
    closePhotoViewer();
    setPrefilledContactPhotoId(photoId);
    setPrefilledContactRequestType(defaultType);
    setActivePage('contact');
    window.scrollTo(0, 0);
  };

  if (activePage === 'admin') {
    return <AdminPortalPage onExitToArchive={() => navigateTo('home')} />;
  }

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <Navbar
        activePage={activePage}
        onNavigate={navigateTo}
        isDark={isDark}
        onToggleTheme={() => setIsDark((d) => !d)}
      />

      <main className="flex-1">
        {activePage === 'home' && (
          <HomePage
            onNavigate={navigateTo}
            onOpenGalleryWithFilter={openGalleryWithFilter}
            onOpenAlbumDetail={openAlbumDetail}
            onOpenPhoto={openPhotoViewer}
          />
        )}

        {activePage === 'gallery' && (
          <GalleryPage
            initialCategoryId={galleryCategoryFilter}
            initialAlbumId={galleryAlbumFilter}
            onOpenPhoto={openPhotoViewer}
          />
        )}

        {activePage === 'albums' && (
          <AlbumsPage
            selectedAlbumId={selectedAlbumId}
            onSelectAlbum={openAlbumDetail}
            onOpenPhoto={openPhotoViewer}
          />
        )}

        {activePage === 'about' && <AboutPage onNavigate={navigateTo} />}

        {activePage === 'contact' && (
          <ContactPage
            prefilledPhotoId={prefilledContactPhotoId}
            prefilledRequestType={prefilledContactRequestType}
          />
        )}
      </main>

      <Footer onNavigate={navigateTo} />

      {viewerIndex >= 0 && viewerList[viewerIndex] && (
        <PhotoViewerModal
          photos={viewerList}
          activeIndex={viewerIndex}
          onChangeIndex={setViewerIndex}
          onClose={closePhotoViewer}
          onJumpToAlbum={openAlbumDetail}
          onRequestAction={handleRequestActionFromViewer}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ArchiveProvider>
        <ArchiveAppShell />
      </ArchiveProvider>
    </ErrorBoundary>
  );
}
