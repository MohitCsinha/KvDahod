import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  Film,
  FolderPlus,
  Globe,
  ImagePlus,
  KeyRound,
  Layers,
  Lock,
  LogIn,
  LogOut,
  Monitor,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Shield,
  ShieldCheck,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BulkPhotoUpdateInput,
  BulkUploadProgress,
  useArchive,
} from '../context/ArchiveContext';
import { FIRESTORE_UPGRADE_URL } from '../firebase';
import {
  Album,
  Category,
  CoverVideoMode,
  DEFAULT_COVER_SETTINGS,
  inferMediaTypeFromUrl,
  isVideoMedia,
  MediaType,
  Photograph,
} from '../types/archive';
import { compressImageFileForFirestore } from '../utils/imageCompression';
import {
  estimateChunkedVideoWriteUnits,
  InspectedVideoFile,
  inspectVideoFile,
  isVideoFileCandidate,
  useResolvedMediaUrl,
} from '../utils/videoMedia';
import { ArchivalMedia } from './ArchivalMedia';

function detectAspectRatio(width: number, height: number): '16:9' | '4:3' | '3:4' {
  if (!width || !height) return '16:9';
  const ratio = width / height;
  if (ratio < 0.9) return '3:4';
  if (ratio > 1.55) return '16:9';
  return '4:3';
}

function formatBytesLabel(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

interface BulkQueueItem {
  queueId: string;
  title: string;
  caption: string;
  imageUrl: string;
  objectPreviewUrl?: string;
  videoFile?: InspectedVideoFile;
  mediaType: MediaType;
  aspectRatio: '16:9' | '4:3' | '3:4';
  sourceLabel: string;
  error?: string;
}

interface AdminPortalPageProps {
  onExitToArchive: () => void;
}

type AdminTab = 'photographs' | 'albums' | 'categories' | 'cover' | 'requests';
type PhotoFilter = 'all' | 'published' | 'hidden';

export function AdminPortalPage({ onExitToArchive }: AdminPortalPageProps) {
  const {
    authReady,
    user,
    isAdmin,
    authError,
    adminPassMode,
    adminLockError,
    adminPortalUnlocked,
    refreshAdminPortalStatus,
    setupAdminPassword,
    unlockAdminPortal,
    changeAdminPassword,
    lockAdminPortal,
    archiveOpenCount,
    categories,
    albums,
    allPhotographs,
    publicPhotographs,
    requests,
    coverSettings,
    coverLoaded,
    dbError,
    ensureArchiveLoaded,
    ensureAdminDataLoaded,
    retryConnection,
    signInWithGoogle,
    signOutUser,
    createCategory,
    updateCategory,
    deleteCategory,
    createAlbum,
    updateAlbum,
    deleteAlbum,
    addPhotograph,
    bulkAddPhotographs,
    updatePhotograph,
    togglePhotoApproval,
    togglePhotoPublished,
    togglePhotoDownload,
    deletePhotograph,
    bulkUpdatePhotographs,
    bulkDeletePhotographs,
    toggleRequestStatus,
    deleteRequest,
    updateCoverSettings,
    resetCoverSettings,
  } = useArchive();

  useEffect(() => {
    if (authReady && isAdmin && user && !adminPortalUnlocked && adminPassMode === 'loading') {
      void refreshAdminPortalStatus();
    }
  }, [
    authReady,
    isAdmin,
    user,
    adminPortalUnlocked,
    adminPassMode,
    refreshAdminPortalStatus,
  ]);

  useEffect(() => {
    if (adminPortalUnlocked && isAdmin) {
      void ensureArchiveLoaded();
      void ensureAdminDataLoaded();
    }
  }, [adminPortalUnlocked, isAdmin, ensureArchiveLoaded, ensureAdminDataLoaded]);

  // Password gate & rotation state
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirm, setSetupConfirm] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [gateBusy, setGateBusy] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);
  const [showPasscodeModal, setShowPasscodeModal] = useState(false);
  const [currentPassInput, setCurrentPassInput] = useState('');
  const [newPassInput, setNewPassInput] = useState('');
  const [confirmNewPassInput, setConfirmNewPassInput] = useState('');
  const [passChangeBusy, setPassChangeBusy] = useState(false);
  const [passChangeError, setPassChangeError] = useState<string | null>(null);

  // Studio tabs & feedback
  const [activeTab, setActiveTab] = useState<AdminTab>('photographs');
  const [photoFilter, setPhotoFilter] = useState<PhotoFilter>('all');
  const [photoAlbumFilter, setPhotoAlbumFilter] = useState<string>('all');
  const [confirmAlbumDeleteId, setConfirmAlbumDeleteId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(
    null
  );

  // Category state
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [editingCat, setEditingCat] = useState<Category | null>(null);

  // Album state
  const [showAlbumForm, setShowAlbumForm] = useState(false);
  const [editingAlbum, setEditingAlbum] = useState<Album | null>(null);
  const [albTitle, setAlbTitle] = useState('');
  const [albCategoryId, setAlbCategoryId] = useState('');
  const [albDate, setAlbDate] = useState('');
  const [albLocation, setAlbLocation] = useState('KV Dahod Campus');
  const [albDesc, setAlbDesc] = useState('');
  const [albNote, setAlbNote] = useState('');
  const [albCoverPhotoId, setAlbCoverPhotoId] = useState('');
  const [albIsPrivate, setAlbIsPrivate] = useState(false);

  // Photograph upload/edit state
  const [showPhotoForm, setShowPhotoForm] = useState(false);
  const [editingPhoto, setEditingPhoto] = useState<Photograph | null>(null);
  const [photoCaption, setPhotoCaption] = useState('');
  const [photoAlbumId, setPhotoAlbumId] = useState('');
  const [photoCategoryId, setPhotoCategoryId] = useState('');
  const [photographer, setPhotographer] = useState('');
  const [capturedDate, setCapturedDate] = useState('');
  const [cameraSpecs, setCameraSpecs] = useState('');
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '4:3' | '3:4'>('4:3');
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [compressedDataUrl, setCompressedDataUrl] = useState('');
  const [pendingVideoFile, setPendingVideoFile] = useState<InspectedVideoFile | null>(null);
  const [pendingVideoPreviewUrl, setPendingVideoPreviewUrl] = useState('');
  const [approveImmediately, setApproveImmediately] = useState(true);
  const [publishImmediately, setPublishImmediately] = useState(true);
  const [allowDownload, setAllowDownload] = useState(false);

  // Cover page settings state
  const [coverEyebrow, setCoverEyebrow] = useState(DEFAULT_COVER_SETTINGS.eyebrow);
  const [coverHeadline, setCoverHeadline] = useState(DEFAULT_COVER_SETTINGS.headline);
  const [coverDesc, setCoverDesc] = useState(DEFAULT_COVER_SETTINGS.description);
  const [coverPrimaryCta, setCoverPrimaryCta] = useState(DEFAULT_COVER_SETTINGS.primaryCtaLabel);
  const [coverSecondaryCta, setCoverSecondaryCta] = useState(DEFAULT_COVER_SETTINGS.secondaryCtaLabel);
  const [coverMediaType, setCoverMediaType] = useState<MediaType>(DEFAULT_COVER_SETTINGS.mediaType);
  const [coverMediaUrl, setCoverMediaUrl] = useState(DEFAULT_COVER_SETTINGS.mediaUrl);
  const [coverVideoMode, setCoverVideoMode] = useState<CoverVideoMode>(DEFAULT_COVER_SETTINGS.videoMode);
  const [coverPendingVideo, setCoverPendingVideo] = useState<InspectedVideoFile | null>(null);
  const [coverPendingPreviewUrl, setCoverPendingPreviewUrl] = useState('');

  // Bulk upload state
  const [showBulkForm, setShowBulkForm] = useState(false);
  const [bulkQueue, setBulkQueue] = useState<BulkQueueItem[]>([]);
  const [bulkCategoryId, setBulkCategoryId] = useState('');
  const [bulkAlbumId, setBulkAlbumId] = useState('');
  const [bulkDefaultCaption, setBulkDefaultCaption] = useState('');
  const [bulkPhotographer, setBulkPhotographer] = useState('');
  const [bulkCapturedDate, setBulkCapturedDate] = useState('');
  const [bulkCameraSpecs, setBulkCameraSpecs] = useState('');
  const [bulkApprove, setBulkApprove] = useState(true);
  const [bulkPublish, setBulkPublish] = useState(true);
  const [bulkDownload, setBulkDownload] = useState(false);
  const [bulkUrlList, setBulkUrlList] = useState('');
  const [bulkDragActive, setBulkDragActive] = useState(false);
  const [bulkCompressing, setBulkCompressing] = useState<{ done: number; total: number } | null>(null);
  const [bulkPrepStopping, setBulkPrepStopping] = useState(false);
  const [bulkQueueLimit, setBulkQueueLimit] = useState(40);
  const [adminPhotosLimit, setAdminPhotosLimit] = useState(50);
  const [bulkUploading, setBulkUploading] = useState<BulkUploadProgress | null>(null);
  const [bulkAbortRequested, setBulkAbortRequested] = useState(false);
  const [singleUploadStatus, setSingleUploadStatus] = useState<string | null>(null);
  const [coverUploadStatus, setCoverUploadStatus] = useState<string | null>(null);

  // Photographs selection & bulk actions state
  const [selectedPhotoIds, setSelectedPhotoIds] = useState<string[]>([]);
  const [bulkMoveAlbumId, setBulkMoveAlbumId] = useState('');
  const [bulkMoveCategoryId, setBulkMoveCategoryId] = useState('');
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [bulkActionProgress, setBulkActionProgress] = useState<{
    done: number;
    total: number;
    label: string;
  } | null>(null);

  const bulkPrepCancelRef = useRef(false);
  const bulkCancelRef = useRef(false);
  const objectUrlsRef = useRef<Set<string>>(new Set());
  const registerObjectUrl = (url: string): string => {
    objectUrlsRef.current.add(url);
    return url;
  };
  const revokeObjectUrl = (url: string) => {
    if (!url) return;
    URL.revokeObjectURL(url);
    objectUrlsRef.current.delete(url);
  };

  useEffect(() => {
    const urls = objectUrlsRef.current;
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  const clearPendingVideo = () => {
    if (pendingVideoPreviewUrl) {
      revokeObjectUrl(pendingVideoPreviewUrl);
    }
    setPendingVideoFile(null);
    setPendingVideoPreviewUrl('');
  };

  const clearPendingCoverVideo = () => {
    if (coverPendingPreviewUrl) {
      revokeObjectUrl(coverPendingPreviewUrl);
    }
    setCoverPendingVideo(null);
    setCoverPendingPreviewUrl('');
  };

  const { resolvedUrl: resolvedCoverMediaUrl, resolving: resolvingCoverPreview } =
    useResolvedMediaUrl(activeTab === 'cover' ? coverMediaUrl : '');

  const selectedPhotoCategoryName = useMemo(
    () => categories.find((c) => c.id === photoCategoryId)?.name ?? '',
    [categories, photoCategoryId]
  );

  const selectedBulkCategoryName = useMemo(
    () => categories.find((c) => c.id === bulkCategoryId)?.name ?? '',
    [categories, bulkCategoryId]
  );

  useEffect(() => {
    if (!coverLoaded) return;
    setCoverEyebrow(coverSettings.eyebrow);
    setCoverHeadline(coverSettings.headline);
    setCoverDesc(coverSettings.description);
    setCoverPrimaryCta(coverSettings.primaryCtaLabel);
    setCoverSecondaryCta(coverSettings.secondaryCtaLabel);
    setCoverMediaType(coverSettings.mediaType);
    setCoverMediaUrl(coverSettings.mediaUrl);
    setCoverVideoMode(coverSettings.videoMode);
  }, [coverLoaded, coverSettings]);

  useEffect(() => {
    if (!albCategoryId && categories[0]) {
      setAlbCategoryId(categories[0].id);
    }
    if (!photoCategoryId && categories[0]) {
      setPhotoCategoryId(categories[0].id);
    }
    if (!photoAlbumId && albums[0]) {
      setPhotoAlbumId(albums[0].id);
    }
    if (!bulkCategoryId && categories[0]) {
      setBulkCategoryId(categories[0].id);
    }
    if (!bulkAlbumId && albums[0]) {
      setBulkAlbumId(albums[0].id);
    }
    if (!bulkMoveCategoryId && categories[0]) {
      setBulkMoveCategoryId(categories[0].id);
    }
    if (!bulkMoveAlbumId && albums[0]) {
      setBulkMoveAlbumId(albums[0].id);
    }
  }, [
    categories,
    albums,
    albCategoryId,
    photoCategoryId,
    photoAlbumId,
    bulkCategoryId,
    bulkAlbumId,
    bulkMoveCategoryId,
    bulkMoveAlbumId,
  ]);

  useEffect(() => {
    const validIds = new Set(allPhotographs.map((p) => p.id));
    setSelectedPhotoIds((prev) => {
      const next = prev.filter((id) => validIds.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [allPhotographs]);

  const filteredPhotographs = useMemo(() => {
    return allPhotographs.filter((p) => {
      if (photoAlbumFilter !== 'all' && p.albumId !== photoAlbumFilter) {
        return false;
      }
      if (photoFilter === 'published') {
        return p.isApproved && p.isPublished && !p.albumIsPrivate;
      }
      if (photoFilter === 'hidden') {
        return !p.isApproved || !p.isPublished || p.albumIsPrivate;
      }
      return true;
    });
  }, [allPhotographs, photoFilter, photoAlbumFilter]);

  const albumTitleById = useMemo(() => {
    const map = new Map<string, string>();
    albums.forEach((alb) => map.set(alb.id, alb.title));
    return map;
  }, [albums]);

  const photoCountByAlbumId = useMemo(() => {
    const map = new Map<string, number>();
    allPhotographs.forEach((p) => {
      map.set(p.albumId, (map.get(p.albumId) ?? 0) + 1);
    });
    return map;
  }, [allPhotographs]);

  const selectedAlbumForDeletion = useMemo(
    () =>
      photoAlbumFilter !== 'all'
        ? albums.find((a) => a.id === photoAlbumFilter) ?? null
        : null,
    [albums, photoAlbumFilter]
  );

  const selectedAlbumTotalPhotos = useMemo(
    () =>
      photoAlbumFilter !== 'all'
        ? allPhotographs.filter((p) => p.albumId === photoAlbumFilter)
        : [],
    [allPhotographs, photoAlbumFilter]
  );

  useEffect(() => {
    if (
      photoAlbumFilter !== 'all' &&
      !albums.some((a) => a.id === photoAlbumFilter)
    ) {
      setPhotoAlbumFilter('all');
      setConfirmAlbumDeleteId(null);
    }
  }, [albums, photoAlbumFilter]);

  const openRequestsCount = useMemo(
    () => requests.filter((r) => r.status === 'open').length,
    [requests]
  );

  const selectedIdSet = useMemo(() => new Set(selectedPhotoIds), [selectedPhotoIds]);
  const visibleSelectedCount = useMemo(
    () => filteredPhotographs.filter((p) => selectedIdSet.has(p.id)).length,
    [filteredPhotographs, selectedIdSet]
  );
  const allVisibleSelected =
    filteredPhotographs.length > 0 &&
    visibleSelectedCount === filteredPhotographs.length;
  const allArchiveSelected =
    allPhotographs.length > 0 && selectedPhotoIds.length === allPhotographs.length;

  const toggleSelectPhoto = (photoId: string) => {
    setConfirmBulkDelete(false);
    setSelectedPhotoIds((prev) =>
      prev.includes(photoId)
        ? prev.filter((id) => id !== photoId)
        : [...prev, photoId]
    );
  };

  const toggleSelectAllVisible = () => {
    setConfirmBulkDelete(false);
    const visibleIds = filteredPhotographs.map((p) => p.id);
    if (visibleIds.length === 0) return;
    if (allVisibleSelected) {
      const visibleSet = new Set(visibleIds);
      setSelectedPhotoIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      setSelectedPhotoIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const selectAllInArchive = () => {
    setConfirmBulkDelete(false);
    setSelectedPhotoIds(allPhotographs.map((p) => p.id));
  };

  const clearPhotoSelection = () => {
    setConfirmBulkDelete(false);
    setSelectedPhotoIds([]);
  };

  const runBulkPhotoUpdate = async (
    patch: BulkPhotoUpdateInput,
    progressLabel: string,
    successSummary: string
  ) => {
    if (selectedPhotoIds.length === 0) return;
    setConfirmBulkDelete(false);
    setBusy(true);
    setFeedback(null);
    setBulkActionProgress({
      done: 0,
      total: selectedPhotoIds.length,
      label: progressLabel,
    });
    const res = await bulkUpdatePhotographs(selectedPhotoIds, patch, (done, total) => {
      setBulkActionProgress({ done, total, label: progressLabel });
    });
    setBulkActionProgress(null);
    setBusy(false);
    if (!res.ok) {
      setFeedback({ type: 'err', msg: res.error });
      return;
    }
    if (res.data.updatedCount === 0) {
      setFeedback({
        type: 'ok',
        msg: 'All selected frames already match that setting (no database writes needed).',
      });
      return;
    }
    setFeedback({
      type: 'ok',
      msg: `${successSummary} (${res.data.updatedCount} frame${res.data.updatedCount === 1 ? '' : 's'}).`,
    });
  };

  const runBulkPhotoDelete = async () => {
    if (selectedPhotoIds.length === 0) return;
    setBusy(true);
    setFeedback(null);
    setBulkActionProgress({
      done: 0,
      total: selectedPhotoIds.length,
      label: 'Deleting selected frames',
    });
    const res = await bulkDeletePhotographs(selectedPhotoIds, (done, total) => {
      setBulkActionProgress({ done, total, label: 'Deleting selected frames' });
    });
    setBulkActionProgress(null);
    setBusy(false);
    setConfirmBulkDelete(false);
    if (!res.ok) {
      setFeedback({ type: 'err', msg: res.error });
      return;
    }
    setSelectedPhotoIds([]);
    setFeedback({
      type: 'ok',
      msg: `Permanently deleted ${res.data.deletedCount} frame${res.data.deletedCount === 1 ? '' : 's'} from the archive.`,
    });
  };

  const runDeletePhotosInAlbum = async (albumId: string) => {
    const album = albums.find((a) => a.id === albumId);
    const targetIds = allPhotographs
      .filter((p) => p.albumId === albumId)
      .map((p) => p.id);
    if (targetIds.length === 0) {
      setConfirmAlbumDeleteId(null);
      return;
    }

    setBusy(true);
    setFeedback(null);
    setBulkActionProgress({
      done: 0,
      total: targetIds.length,
      label: `Deleting photos from "${album?.title ?? 'album'}"`,
    });
    const res = await bulkDeletePhotographs(targetIds, (done, total) => {
      setBulkActionProgress({
        done,
        total,
        label: `Deleting photos from "${album?.title ?? 'album'}"`,
      });
    });
    setBulkActionProgress(null);
    setBusy(false);
    setConfirmAlbumDeleteId(null);
    if (!res.ok) {
      setFeedback({ type: 'err', msg: res.error });
      return;
    }
    const deletedSet = new Set(targetIds);
    setSelectedPhotoIds((prev) => prev.filter((id) => !deletedSet.has(id)));
    setFeedback({
      type: 'ok',
      msg: `Deleted all ${res.data.deletedCount} photo${res.data.deletedCount === 1 ? '' : 's'} from album "${album?.title ?? 'selected album'}".`,
    });
  };

  const handleSetupPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGateError(null);
    if (setupPassword.trim().length < 8) {
      setGateError('Password must be at least 8 characters long.');
      return;
    }
    if (setupPassword !== setupConfirm) {
      setGateError('Passwords do not match.');
      return;
    }
    setGateBusy(true);
    const res = await setupAdminPassword(setupPassword);
    setGateBusy(false);
    if (!res.ok) {
      setGateError(res.error);
      return;
    }
    setSetupPassword('');
    setSetupConfirm('');
  };

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGateError(null);
    if (!loginPassword.trim()) {
      setGateError('Enter the administrator portal password.');
      return;
    }
    setGateBusy(true);
    const res = await unlockAdminPortal(loginPassword);
    setGateBusy(false);
    if (!res.ok) {
      setGateError(res.error);
      return;
    }
    setLoginPassword('');
  };

  const handleChangePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassChangeError(null);
    if (!currentPassInput.trim()) {
      setPassChangeError('Enter your current admin passcode.');
      return;
    }
    if (newPassInput.trim().length < 8) {
      setPassChangeError('New passcode must be at least 8 characters long.');
      return;
    }
    if (newPassInput !== confirmNewPassInput) {
      setPassChangeError('New passcodes do not match.');
      return;
    }
    setPassChangeBusy(true);
    const res = await changeAdminPassword(currentPassInput, newPassInput);
    setPassChangeBusy(false);
    if (!res.ok) {
      setPassChangeError(res.error);
      return;
    }
    setCurrentPassInput('');
    setNewPassInput('');
    setConfirmNewPassInput('');
    setShowPasscodeModal(false);
    setFeedback({ type: 'ok', msg: 'Admin portal passcode updated in Firestore.' });
  };

  const showResult = (res: { ok: boolean; error?: string }, okMsg: string) => {
    if (res.ok) {
      setFeedback({ type: 'ok', msg: okMsg });
    } else {
      setFeedback({ type: 'err', msg: res.error ?? 'Operation failed.' });
    }
  };

  // Category handlers
  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    if (editingCat) {
      const res = await updateCategory(editingCat.id, catName, catDesc);
      showResult(res, `Updated category "${catName.trim()}".`);
      if (res.ok) {
        setEditingCat(null);
        setCatName('');
        setCatDesc('');
      }
    } else {
      const res = await createCategory(catName, catDesc);
      showResult(res, `Category "${catName.trim()}" saved to database.`);
      if (res.ok) {
        setCatName('');
        setCatDesc('');
      }
    }
    setBusy(false);
  };

  const handleDeleteCategory = async (cat: Category) => {
    setBusy(true);
    setFeedback(null);
    const res = await deleteCategory(cat.id);
    showResult(res, `Deleted category "${cat.name}".`);
    setBusy(false);
  };

  // Album handlers
  const openNewAlbumForm = () => {
    setEditingAlbum(null);
    setAlbTitle('');
    setAlbCategoryId(categories[0]?.id ?? '');
    setAlbDate('');
    setAlbLocation('KV Dahod Campus');
    setAlbDesc('');
    setAlbNote('');
    setAlbCoverPhotoId('');
    setAlbIsPrivate(false);
    setShowAlbumForm(true);
  };

  const openEditAlbumForm = (album: Album) => {
    setEditingAlbum(album);
    setAlbTitle(album.title);
    setAlbCategoryId(album.categoryId);
    setAlbDate(album.eventDate);
    setAlbLocation(album.location);
    setAlbDesc(album.description);
    setAlbNote(album.curatorialNote);
    setAlbCoverPhotoId(album.coverPhotoId);
    setAlbIsPrivate(album.isPrivate);
    setShowAlbumForm(true);
  };

  const handleSaveAlbum = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);

    if (editingAlbum) {
      const res = await updateAlbum(editingAlbum.id, {
        title: albTitle,
        categoryId: albCategoryId,
        eventDate: albDate,
        location: albLocation,
        description: albDesc,
        curatorialNote: albNote,
        coverPhotoId: albCoverPhotoId,
        isPrivate: albIsPrivate,
      });
      showResult(res, `Updated album "${albTitle.trim()}".`);
      if (res.ok) {
        setShowAlbumForm(false);
        setEditingAlbum(null);
      }
    } else {
      const res = await createAlbum({
        title: albTitle,
        categoryId: albCategoryId,
        eventDate: albDate,
        location: albLocation,
        description: albDesc,
        curatorialNote: albNote,
        isPrivate: albIsPrivate,
      });
      showResult(res, `Created album "${albTitle.trim()}".`);
      if (res.ok) {
        setShowAlbumForm(false);
      }
    }

    setBusy(false);
  };

  const handleDeleteAlbum = async (album: Album) => {
    setBusy(true);
    setFeedback(null);
    const res = await deleteAlbum(album.id);
    showResult(res, `Deleted album "${album.title}".`);
    setBusy(false);
  };

  // Photo & video handlers
  const openNewPhotoForm = () => {
    setShowBulkForm(false);
    setEditingPhoto(null);
    setPhotoCaption('');
    setPhotoAlbumId(albums[0]?.id ?? '');
    setPhotoCategoryId(categories[0]?.id ?? '');
    setPhotographer('');
    setCapturedDate('');
    setCameraSpecs('');
    setAspectRatio('4:3');
    setImageUrlInput('');
    setCompressedDataUrl('');
    clearPendingVideo();
    setApproveImmediately(true);
    setPublishImmediately(true);
    setAllowDownload(false);
    setShowPhotoForm(true);
  };

  const openBulkUploadForm = () => {
    setShowPhotoForm(false);
    setEditingPhoto(null);
    if (!bulkCategoryId && categories[0]) setBulkCategoryId(categories[0].id);
    if (!bulkAlbumId && albums[0]) setBulkAlbumId(albums[0].id);
    setShowBulkForm(true);
  };

  const processBulkFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter(
      (f) =>
        f.type.startsWith('image/') ||
        /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i.test(f.name) ||
        isVideoFileCandidate(f)
    );
    if (files.length === 0) {
      setFeedback({
        type: 'err',
        msg: 'No supported image or video files found. Select images (JPEG, PNG, WebP, etc.) or MP4, WebM, MOV, M4V videos.',
      });
      return;
    }

    bulkPrepCancelRef.current = false;
    setBulkPrepStopping(false);
    setFeedback(null);
    setBulkCompressing({ done: 0, total: files.length });

    const pendingFlush: BulkQueueItem[] = [];
    const failedFiles: string[] = [];
    const categoryTitle = selectedBulkCategoryName || 'Archive Category';
    let nextIndex = 0;
    let completedCount = 0;
    let totalAdded = 0;
    let lastProgressUpdate = 0;

    const flushPrepared = (forceFlush = false) => {
      if (pendingFlush.length >= 25 || (forceFlush && pendingFlush.length > 0)) {
        const chunk = pendingFlush.splice(0, pendingFlush.length);
        totalAdded += chunk.length;
        setBulkQueue((prev) => [...prev, ...chunk]);
      }
    };

    const workerCount = Math.min(4, files.length);
    const runWorker = async () => {
      while (true) {
        if (bulkPrepCancelRef.current) return;
        const i = nextIndex;
        nextIndex += 1;
        if (i >= files.length) return;

        const file = files[i];
        await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
        if (bulkPrepCancelRef.current) return;

        if (isVideoFileCandidate(file)) {
          const res = await inspectVideoFile(file);
          if (res.ok) {
            const previewUrl = registerObjectUrl(URL.createObjectURL(file));
            pendingFlush.push({
              queueId: `q-vid-${Date.now().toString(36)}-${i}-${Math.random().toString(36).slice(2, 6)}`,
              title: categoryTitle,
              caption: '',
              imageUrl: previewUrl,
              objectPreviewUrl: previewUrl,
              videoFile: res.data,
              mediaType: 'video',
              aspectRatio: res.data.aspectRatio,
              sourceLabel: `${file.name} (${formatBytesLabel(file.size)}) · VIDEO`,
            });
          } else {
            failedFiles.push(`${file.name}: ${res.error}`);
          }
        } else {
          const res = await compressImageFileForFirestore(file);
          if (res.ok) {
            pendingFlush.push({
              queueId: `q-${Date.now().toString(36)}-${i}-${Math.random().toString(36).slice(2, 6)}`,
              title: categoryTitle,
              caption: '',
              imageUrl: res.dataUrl,
              mediaType: 'image',
              aspectRatio: res.aspectRatio,
              sourceLabel: `${file.name} (${Math.round(res.dataUrl.length / 1024)} KB)`,
            });
          } else {
            failedFiles.push(`${file.name}: ${res.error}`);
          }
        }

        completedCount += 1;
        flushPrepared(false);
        const now = Date.now();
        if (now - lastProgressUpdate > 60 || completedCount === files.length) {
          lastProgressUpdate = now;
          setBulkCompressing({ done: completedCount, total: files.length });
        }
      }
    };

    await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
    flushPrepared(true);

    const wasStopped = bulkPrepCancelRef.current;
    bulkPrepCancelRef.current = false;
    setBulkPrepStopping(false);
    setBulkCompressing(null);

    if (wasStopped) {
      setFeedback({
        type: 'ok',
        msg: `Preparation stopped. Queued ${totalAdded} media item${totalAdded === 1 ? '' : 's'} under "${categoryTitle}".`,
      });
    } else if (failedFiles.length > 0) {
      setFeedback({
        type: 'err',
        msg: `Queued ${totalAdded} item(s). ${failedFiles.length} skipped (${failedFiles[0]}).`,
      });
    } else if (totalAdded > 0) {
      setFeedback({
        type: 'ok',
        msg: `Queued ${totalAdded} media item${totalAdded === 1 ? '' : 's'} under "${categoryTitle}". Review captions and click Upload All.`,
      });
    }
  };

  const handleBulkFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      await processBulkFiles(files);
    }
    e.target.value = '';
  };

  const handleBulkDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setBulkDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await processBulkFiles(e.dataTransfer.files);
    }
  };

  const handleAddBulkUrls = () => {
    const lines = bulkUrlList
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const validUrls = lines.filter((line) => line.startsWith('https://'));
    const invalidCount = lines.length - validUrls.length;
    const categoryTitle = selectedBulkCategoryName || 'Archive Category';
    if (validUrls.length > 0) {
      const additions: BulkQueueItem[] = validUrls.map((url, idx) => {
        const mediaType = inferMediaTypeFromUrl(url);
        return {
          queueId: `q-url-${Date.now().toString(36)}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          title: categoryTitle,
          caption: '',
          imageUrl: url,
          mediaType,
          aspectRatio: mediaType === 'video' ? '16:9' : '4:3',
          sourceLabel: mediaType === 'video' ? `${url} · VIDEO` : url,
        };
      });
      setBulkQueue((prev) => [...prev, ...additions]);
      setBulkUrlList('');
    }
    if (invalidCount > 0) {
      setFeedback({
        type: 'err',
        msg: `Added ${validUrls.length} URL(s). Skipped ${invalidCount} non-HTTPS link(s).`,
      });
    } else if (validUrls.length > 0) {
      setFeedback({
        type: 'ok',
        msg: `Added ${validUrls.length} HTTPS media URL(s) to the bulk queue.`,
      });
    }
  };

  const handleBulkUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (bulkQueue.length === 0) {
      setFeedback({ type: 'err', msg: 'Add at least one photo or video to the queue first.' });
      return;
    }
    if (!bulkCategoryId || !bulkAlbumId) {
      setFeedback({ type: 'err', msg: 'Select a category and event album for this batch.' });
      return;
    }

    const fallbackAlbum = albums.find((a) => a.id === bulkAlbumId);
    const defaultCap =
      bulkDefaultCaption.trim() ||
      (fallbackAlbum ? `Archival media from ${fallbackAlbum.title}.` : '');

    if (!defaultCap && bulkQueue.some((q) => !q.caption.trim())) {
      setFeedback({
        type: 'err',
        msg: 'Enter a Default Batch Caption or provide a caption on every queued item.',
      });
      return;
    }

    const batchTitle = selectedBulkCategoryName || bulkQueue[0].title;
    bulkCancelRef.current = false;
    setBulkAbortRequested(false);
    setBusy(true);
    setFeedback(null);
    setBulkUploading({ completed: 0, total: bulkQueue.length, currentTitle: batchTitle });

    const payload = bulkQueue.map((item) => ({
      queueId: item.queueId,
      title: batchTitle,
      caption: item.caption.trim() || defaultCap,
      albumId: bulkAlbumId,
      categoryId: bulkCategoryId,
      imageUrl: item.videoFile ? '' : item.imageUrl,
      videoFile: item.videoFile,
      mediaType: item.mediaType,
      aspectRatio: item.aspectRatio,
      capturedDate: bulkCapturedDate,
      photographer: bulkPhotographer,
      cameraSpecs: bulkCameraSpecs,
      isApproved: bulkApprove,
      isPublished: bulkPublish,
      downloadPermitted: bulkDownload,
    }));

    let res: Awaited<ReturnType<typeof bulkAddPhotographs>>;
    try {
      res = await bulkAddPhotographs(
        payload,
        (progress) => {
          setBulkUploading(progress);
        },
        () => bulkCancelRef.current
      );
    } finally {
      bulkCancelRef.current = false;
      setBulkAbortRequested(false);
      setBulkUploading(null);
      setBusy(false);
    }

    if (!res.ok) {
      setFeedback({ type: 'err', msg: res.error });
      return;
    }

    const { succeededQueueIds, failed } = res.data;
    const succeededSet = new Set(succeededQueueIds);
    const failedMap = new Map(failed.map((f) => [f.queueId, f.error]));

    setBulkQueue((prev) => {
      for (const item of prev) {
        if (succeededSet.has(item.queueId) && item.objectPreviewUrl) {
          revokeObjectUrl(item.objectPreviewUrl);
        }
      }
      return prev
        .filter((item) => !succeededSet.has(item.queueId))
        .map((item) => ({
          ...item,
          error: failedMap.get(item.queueId),
        }));
    });

    if (failed.length === 0) {
      setFeedback({
        type: 'ok',
        msg: `Successfully uploaded ${succeededQueueIds.length} item${succeededQueueIds.length === 1 ? '' : 's'} under "${batchTitle}".`,
      });
      setShowBulkForm(false);
    } else {
      setFeedback({
        type: 'err',
        msg: `Uploaded ${succeededQueueIds.length} item(s), but ${failed.length} failed. Review the highlighted items below and retry.`,
      });
    }
  };

  const openEditPhotoForm = (photo: Photograph) => {
    setShowBulkForm(false);
    setEditingPhoto(photo);
    setPhotoCaption(photo.caption);
    setPhotoAlbumId(photo.albumId);
    setPhotoCategoryId(photo.categoryId);
    setPhotographer(photo.photographer);
    setCapturedDate(photo.capturedDate);
    setCameraSpecs(photo.cameraSpecs);
    setAspectRatio(photo.aspectRatio);
    setImageUrlInput(photo.imageUrl);
    setCompressedDataUrl('');
    clearPendingVideo();
    setApproveImmediately(photo.isApproved);
    setPublishImmediately(photo.isPublished);
    setAllowDownload(photo.downloadPermitted);
    setShowPhotoForm(true);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFeedback(null);

    if (file.type.startsWith('image/')) {
      clearPendingVideo();
      setBusy(true);
      const result = await compressImageFileForFirestore(file);
      setBusy(false);
      if (!result.ok) {
        setFeedback({ type: 'err', msg: result.error });
        return;
      }
      setCompressedDataUrl(result.dataUrl);
      setImageUrlInput('');
      setAspectRatio(result.aspectRatio);
      return;
    }

    if (isVideoFileCandidate(file)) {
      setBusy(true);
      const result = await inspectVideoFile(file);
      setBusy(false);
      if (!result.ok) {
        setFeedback({ type: 'err', msg: result.error });
        return;
      }
      clearPendingVideo();
      setCompressedDataUrl('');
      setImageUrlInput('');
      setPendingVideoFile(result.data);
      setPendingVideoPreviewUrl(registerObjectUrl(URL.createObjectURL(file)));
      setAspectRatio(result.data.aspectRatio);
      return;
    }

    setFeedback({
      type: 'err',
      msg: 'Unsupported file type. Choose a JPEG, PNG, or WebP image, or an MP4, WebM, MOV, or M4V video.',
    });
  };

  const handleSavePhoto = async (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedTitle = selectedPhotoCategoryName.trim();
    if (!resolvedTitle) {
      setFeedback({ type: 'err', msg: 'Select a valid category before saving.' });
      return;
    }

    setBusy(true);
    setSingleUploadStatus('Saving to Database...');
    setFeedback(null);

    try {
      if (editingPhoto) {
        const res = await updatePhotograph(editingPhoto.id, {
          title: resolvedTitle,
          caption: photoCaption,
          albumId: photoAlbumId,
          categoryId: photoCategoryId,
          capturedDate,
          photographer,
          cameraSpecs,
          aspectRatio,
          isApproved: approveImmediately,
          isPublished: publishImmediately,
          downloadPermitted: allowDownload,
        });
        showResult(res, `Updated archive record under "${resolvedTitle}".`);
        if (res.ok) {
          setShowPhotoForm(false);
          setEditingPhoto(null);
        }
      } else {
        const finalImageUrl = pendingVideoFile ? '' : compressedDataUrl || imageUrlInput.trim();
        const detectedType: MediaType = pendingVideoFile
          ? 'video'
          : compressedDataUrl
          ? 'image'
          : inferMediaTypeFromUrl(finalImageUrl);
        const res = await addPhotograph(
          {
            title: resolvedTitle,
            caption: photoCaption,
            albumId: photoAlbumId,
            categoryId: photoCategoryId,
            imageUrl: finalImageUrl,
            videoFile: pendingVideoFile ?? undefined,
            mediaType: detectedType,
            aspectRatio,
            capturedDate,
            photographer,
            cameraSpecs,
            isApproved: approveImmediately,
            isPublished: publishImmediately,
            downloadPermitted: allowDownload,
          },
          (status) => setSingleUploadStatus(status)
        );
        showResult(
          res,
          `Saved ${detectedType === 'video' ? 'video' : 'photograph'} under "${resolvedTitle}" to archive.`
        );
        if (res.ok) {
          setShowPhotoForm(false);
          setCompressedDataUrl('');
          setImageUrlInput('');
          clearPendingVideo();
        }
      }
    } finally {
      setSingleUploadStatus(null);
      setBusy(false);
    }
  };

  const handleCoverFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFeedback(null);

    if (file.type.startsWith('image/')) {
      clearPendingCoverVideo();
      const result = await compressImageFileForFirestore(file);
      if (!result.ok) {
        setFeedback({ type: 'err', msg: result.error });
        return;
      }
      setCoverMediaType('image');
      setCoverMediaUrl(result.dataUrl);
      return;
    }

    if (isVideoFileCandidate(file)) {
      setBusy(true);
      const result = await inspectVideoFile(file);
      setBusy(false);
      if (!result.ok) {
        setFeedback({ type: 'err', msg: result.error });
        return;
      }
      clearPendingCoverVideo();
      setCoverMediaType('video');
      setCoverPendingVideo(result.data);
      setCoverPendingPreviewUrl(registerObjectUrl(URL.createObjectURL(file)));
      return;
    }

    setFeedback({
      type: 'err',
      msg: 'Unsupported file type. Choose a JPEG, PNG, or WebP photo, or an MP4, WebM, MOV, or M4V video.',
    });
  };

  const handleSaveCoverPage = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setCoverUploadStatus('Saving Cover Page...');
    setFeedback(null);

    try {
      const res = await updateCoverSettings(
        {
          eyebrow: coverEyebrow,
          headline: coverHeadline,
          description: coverDesc,
          primaryCtaLabel: coverPrimaryCta,
          secondaryCtaLabel: coverSecondaryCta,
          mediaType: coverPendingVideo ? 'video' : coverMediaType,
          mediaUrl: coverPendingVideo ? '' : coverMediaUrl.trim(),
          videoFile: coverPendingVideo ?? undefined,
          videoMode: coverVideoMode,
        },
        (status) => setCoverUploadStatus(status)
      );

      showResult(res, 'Cover page updated and synced live.');
      if (res.ok) {
        clearPendingCoverVideo();
      }
    } finally {
      setCoverUploadStatus(null);
      setBusy(false);
    }
  };

  const handleResetCoverPage = async () => {
    setBusy(true);
    setFeedback(null);
    const res = await resetCoverSettings();
    if (res.ok) {
      clearPendingCoverVideo();
    }
    showResult(res, 'Cover page restored to default scroll-film and archive copy.');
    setBusy(false);
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#0B0A09] text-[#F4EFE6]">
      {/* Dedicated Restricted Admin Top Bar */}
      <header className="border-b border-[rgba(244,239,230,0.12)] bg-[#141210]">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-6 py-4 lg:px-12">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onExitToArchive}
              className="inline-flex cursor-pointer items-center gap-2 rounded-sm border border-[rgba(244,239,230,0.16)] px-3 py-1.5 font-mono text-[11px] tracking-[0.12em] text-[#D8D0C5] uppercase transition-colors hover:border-[#D4A359] hover:text-[#F4EFE6]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Public Archive</span>
            </button>

            <div className="border-l border-[rgba(244,239,230,0.12)] pl-4">
              <p className="font-mono text-[10px] tracking-[0.2em] text-[#D4A359] uppercase">
                Restricted Curator Console
              </p>
              <h1 className="font-serif text-xl font-medium text-[#F4EFE6]">
                KV Dahod — Admin Portal
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {adminPortalUnlocked && isAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => retryConnection()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-sm border border-[rgba(244,239,230,0.16)] px-3 py-1.5 font-mono text-[11px] tracking-[0.12em] text-[#D8D0C5] uppercase transition-colors hover:border-[#D4A359] hover:text-[#F4EFE6]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Sync</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPassChangeError(null);
                    setShowPasscodeModal((v) => !v);
                  }}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-sm border border-[rgba(244,239,230,0.16)] px-3 py-1.5 font-mono text-[11px] tracking-[0.12em] text-[#D8D0C5] uppercase transition-colors hover:border-[#D4A359] hover:text-[#F4EFE6]"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>{showPasscodeModal ? 'Close Passcode' : 'Change Passcode'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void lockAdminPortal()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-sm border border-[rgba(244,239,230,0.16)] px-3 py-1.5 font-mono text-[11px] tracking-[0.12em] text-[#A89F91] uppercase transition-colors hover:border-amber-400 hover:text-amber-300"
                >
                  <Lock className="h-3.5 w-3.5" />
                  <span>Lock Portal</span>
                </button>
              </>
            )}

            {user && (
              <button
                type="button"
                onClick={() => void signOutUser()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-sm border border-[rgba(244,239,230,0.16)] px-3 py-1.5 font-mono text-[11px] tracking-[0.12em] text-[#A89F91] uppercase transition-colors hover:border-[#D4A359] hover:text-[#F4EFE6]"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col px-6 py-10 lg:px-12">
        {/* Gate 1: Google Curator Sign-In */}
        {!authReady ? (
          <div className="flex flex-1 items-center justify-center py-20 font-mono text-xs tracking-[0.15em] text-[#A89F91] uppercase">
            Verifying curator Google authentication...
          </div>
        ) : !user ? (
          <div className="flex flex-1 items-center justify-center py-12">
            <div className="w-full max-w-md rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#141210] p-8 text-center">
              <Shield className="mx-auto h-9 w-9 text-[#D4A359]" />
              <p className="mt-4 font-mono text-[10px] tracking-[0.2em] text-[#D4A359] uppercase">
                Restricted Archive · Step 1 of 2
              </p>
              <h2 className="mt-2 font-serif text-3xl text-[#F4EFE6]">
                Curator Google Verification
              </h2>
              <p className="mt-3 text-xs leading-relaxed text-[#A89F91]">
                Sign in with an authorized KV Dahod curator Google account first to verify
                permissions and unlock the second-layer passcode lock.
              </p>
              {authError && (
                <p
                  role="alert"
                  className="mt-4 rounded-sm border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-300"
                >
                  {authError}
                </p>
              )}
              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                className="mt-6 inline-flex cursor-pointer items-center gap-2 rounded-sm bg-[#D4A359] px-6 py-2.5 font-mono text-xs font-semibold tracking-[0.14em] text-[#0B0A09] uppercase transition-colors hover:bg-[#E2B46A]"
              >
                <LogIn className="h-4 w-4" />
                <span>Sign In with Google</span>
              </button>
            </div>
          </div>
        ) : !isAdmin ? (
          <div className="flex flex-1 items-center justify-center py-12">
            <div className="w-full max-w-md rounded-sm border border-amber-500/35 bg-[#141210] p-8 text-center">
              <Lock className="mx-auto h-9 w-9 text-amber-400" />
              <h2 className="mt-4 font-serif text-3xl text-[#F4EFE6]">
                Authorized Curator Required
              </h2>
              <p className="mt-2 font-mono text-xs text-[#D4A359]">{user.email}</p>
              <p className="mt-3 text-xs leading-relaxed text-[#A89F91]">
                This Google account does not have curator write permissions in Firestore
                for the KV Dahod archive. Sign out and authenticate with an authorized
                curator email.
              </p>
              <button
                type="button"
                onClick={() => void signOutUser()}
                className="mt-6 inline-flex cursor-pointer items-center gap-2 rounded-sm border border-[rgba(244,239,230,0.2)] px-5 py-2 font-mono text-xs tracking-[0.12em] text-[#F4EFE6] uppercase hover:border-[#D4A359]"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        ) : adminPassMode === 'loading' ? (
          <div className="flex flex-1 items-center justify-center py-20 font-mono text-xs tracking-[0.15em] text-[#A89F91] uppercase">
            Checking Firebase admin passcode lock...
          </div>
        ) : adminPassMode === 'error' ? (
          <div className="flex flex-1 items-center justify-center py-12">
            <div className="w-full max-w-md rounded-sm border border-amber-500/35 bg-[#141210] p-8 text-center">
              <AlertTriangle className="mx-auto h-9 w-9 text-amber-400" />
              <h2 className="mt-4 font-serif text-3xl text-[#F4EFE6]">
                Firestore Lock Unavailable
              </h2>
              <p className="mt-3 text-xs leading-relaxed text-amber-200/90">
                {adminLockError ??
                  'Could not read admin passcode status from Firestore site_settings.'}
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => void refreshAdminPortalStatus()}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-sm bg-[#D4A359] px-5 py-2 font-mono text-xs font-semibold tracking-[0.12em] text-[#0B0A09] uppercase hover:bg-[#E2B46A]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Retry</span>
                </button>
                <a
                  href={FIRESTORE_UPGRADE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-sm border border-[rgba(244,239,230,0.2)] px-4 py-2 font-mono text-xs tracking-[0.12em] text-[#F4EFE6] uppercase hover:border-[#D4A359]"
                >
                  <span>Firebase Console</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          </div>
        ) : !adminPortalUnlocked ? (
          /* Gate 2: Firestore Passcode Lock */
          <div className="flex flex-1 items-center justify-center py-12">
            <div className="w-full max-w-md rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#141210] p-8">
              <div className="flex items-center gap-3 text-[#D4A359]">
                <KeyRound className="h-6 w-6" />
                <span className="font-mono text-[11px] tracking-[0.2em] uppercase">
                  {adminPassMode === 'unclaimed'
                    ? 'Step 2 of 2 · Initial Passcode Setup'
                    : 'Step 2 of 2 · Passcode Lock'}
                </span>
              </div>

              {adminPassMode === 'unclaimed' ? (
                <>
                  <h2 className="mt-4 font-serif text-3xl text-[#F4EFE6]">
                    Set Admin Portal Passcode
                  </h2>
                  <p className="mt-2.5 text-xs leading-relaxed text-[#A89F91]">
                    Verified curator <span className="text-[#D4A359]">{user.email}</span>.
                    Choose a strong passcode (minimum 8 characters) to secure the Admin
                    Portal in Firestore.
                  </p>

                  <form onSubmit={handleSetupPasswordSubmit} className="mt-6 space-y-4">
                    <div>
                      <label
                        htmlFor="admin-setup-pass"
                        className="block font-mono text-[11px] tracking-[0.12em] text-[#D8D0C5] uppercase"
                      >
                        New Admin Passcode
                      </label>
                      <input
                        id="admin-setup-pass"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        maxLength={128}
                        autoComplete="new-password"
                        value={setupPassword}
                        onChange={(e) => setSetupPassword(e.target.value)}
                        placeholder="Minimum 8 characters"
                        className="mt-1.5 w-full rounded-sm border border-[rgba(244,239,230,0.16)] bg-[#0B0A09] px-3.5 py-2.5 text-sm text-[#F4EFE6] focus:border-[#D4A359] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="admin-setup-confirm"
                        className="block font-mono text-[11px] tracking-[0.12em] text-[#D8D0C5] uppercase"
                      >
                        Confirm Passcode
                      </label>
                      <input
                        id="admin-setup-confirm"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        maxLength={128}
                        autoComplete="new-password"
                        value={setupConfirm}
                        onChange={(e) => setSetupConfirm(e.target.value)}
                        placeholder="Re-enter passcode"
                        className="mt-1.5 w-full rounded-sm border border-[rgba(244,239,230,0.16)] bg-[#0B0A09] px-3.5 py-2.5 text-sm text-[#F4EFE6] focus:border-[#D4A359] focus:outline-none"
                      />
                    </div>

                    <label className="flex cursor-pointer items-center gap-2 text-xs text-[#A89F91]">
                      <input
                        type="checkbox"
                        checked={showPassword}
                        onChange={(e) => setShowPassword(e.target.checked)}
                        className="accent-[#D4A359]"
                      />
                      <span>Show passcode</span>
                    </label>

                    {gateError && (
                      <p
                        role="alert"
                        className="rounded-sm border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-300"
                      >
                        {gateError}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={gateBusy}
                      className="w-full cursor-pointer rounded-sm bg-[#D4A359] px-5 py-2.5 font-mono text-xs font-semibold tracking-[0.14em] text-[#0B0A09] uppercase transition-colors hover:bg-[#E2B46A] disabled:opacity-50"
                    >
                      {gateBusy ? 'Securing Portal...' : 'Save Passcode & Unlock'}
                    </button>
                  </form>
                </>
              ) : (
                <>
                  <h2 className="mt-4 font-serif text-3xl text-[#F4EFE6]">
                    Enter Admin Passcode
                  </h2>
                  <p className="mt-2.5 text-xs leading-relaxed text-[#A89F91]">
                    Curator <span className="text-[#D4A359]">{user.email}</span> verified.
                    Enter your Firestore admin passcode to open the workspace.
                  </p>

                  <form onSubmit={handleUnlockSubmit} className="mt-6 space-y-4">
                    <div>
                      <label
                        htmlFor="admin-unlock-pass"
                        className="block font-mono text-[11px] tracking-[0.12em] text-[#D8D0C5] uppercase"
                      >
                        Portal Passcode
                      </label>
                      <input
                        id="admin-unlock-pass"
                        type={showPassword ? 'text' : 'password'}
                        required
                        maxLength={128}
                        autoComplete="current-password"
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder="Enter administrator passcode"
                        className="mt-1.5 w-full rounded-sm border border-[rgba(244,239,230,0.16)] bg-[#0B0A09] px-3.5 py-2.5 text-sm text-[#F4EFE6] focus:border-[#D4A359] focus:outline-none"
                      />
                    </div>

                    <label className="flex cursor-pointer items-center gap-2 text-xs text-[#A89F91]">
                      <input
                        type="checkbox"
                        checked={showPassword}
                        onChange={(e) => setShowPassword(e.target.checked)}
                        className="accent-[#D4A359]"
                      />
                      <span>Show passcode</span>
                    </label>

                    {gateError && (
                      <p
                        role="alert"
                        className="rounded-sm border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-300"
                      >
                        {gateError}
                      </p>
                    )}

                    <button
                      type="submit"
                      disabled={gateBusy}
                      className="w-full cursor-pointer rounded-sm bg-[#D4A359] px-5 py-2.5 font-mono text-xs font-semibold tracking-[0.14em] text-[#0B0A09] uppercase transition-colors hover:bg-[#E2B46A] disabled:opacity-50"
                    >
                      {gateBusy ? 'Verifying...' : 'Unlock Admin Portal'}
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        ) : (
          /* Full Admin Workspace */
          <div className="space-y-8">
            {showPasscodeModal && (
              <form
                onSubmit={handleChangePasswordSubmit}
                className="space-y-4 rounded-sm border border-[#D4A359]/40 bg-[#141210] p-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-mono text-[10px] tracking-[0.2em] text-[#D4A359] uppercase">
                      Firestore Passcode Lock
                    </p>
                    <h3 className="mt-1 font-serif text-2xl text-[#F4EFE6]">
                      Rotate Admin Passcode
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowPasscodeModal(false)}
                    className="cursor-pointer rounded-sm border border-[rgba(244,239,230,0.16)] p-1.5 text-[#A89F91] hover:border-[#D4A359] hover:text-[#F4EFE6]"
                    aria-label="Close passcode form"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs text-[#D8D0C5]">Current Passcode</label>
                    <input
                      type="password"
                      required
                      value={currentPassInput}
                      onChange={(e) => setCurrentPassInput(e.target.value)}
                      placeholder="Current passcode"
                      className="mt-1.5 w-full rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#0B0A09] px-3 py-2 text-sm text-[#F4EFE6]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#D8D0C5]">
                      New Passcode (Min 8 chars)
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      maxLength={128}
                      value={newPassInput}
                      onChange={(e) => setNewPassInput(e.target.value)}
                      placeholder="New passcode"
                      className="mt-1.5 w-full rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#0B0A09] px-3 py-2 text-sm text-[#F4EFE6]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#D8D0C5]">
                      Confirm New Passcode
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      maxLength={128}
                      value={confirmNewPassInput}
                      onChange={(e) => setConfirmNewPassInput(e.target.value)}
                      placeholder="Re-enter new passcode"
                      className="mt-1.5 w-full rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#0B0A09] px-3 py-2 text-sm text-[#F4EFE6]"
                    />
                  </div>
                </div>

                {passChangeError && (
                  <p
                    role="alert"
                    className="rounded-sm border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-300"
                  >
                    {passChangeError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={passChangeBusy}
                  className="cursor-pointer rounded-sm bg-[#D4A359] px-5 py-2 font-mono text-xs font-semibold tracking-[0.12em] text-[#0B0A09] uppercase hover:bg-[#E2B46A] disabled:opacity-50"
                >
                  {passChangeBusy ? 'Updating Passcode...' : 'Save New Passcode'}
                </button>
              </form>
            )}

            {dbError && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-4 rounded-sm border border-amber-500/40 bg-amber-500/10 px-5 py-4 text-xs text-amber-200"
              >
                <div className="flex items-start gap-3">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <p className="leading-relaxed">{dbError}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={retryConnection}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-sm bg-[#D4A359] px-3.5 py-1.5 font-mono text-[11px] font-semibold text-[#0B0A09] uppercase hover:bg-[#E2B46A]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Retry</span>
                  </button>
                  <a
                    href={FIRESTORE_UPGRADE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-sm border border-amber-400/40 px-3.5 py-1.5 font-mono text-[11px] text-amber-200 uppercase hover:border-amber-300"
                  >
                    <span>Open Firebase Console</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            )}

            {/* Curator Identity & Live Archive Metrics */}
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
              <div className="rounded-sm border border-[rgba(244,239,230,0.1)] bg-[#141210] p-4">
                <p className="font-mono text-[10px] tracking-[0.18em] text-[#A89F91] uppercase">
                  Published Plates
                </p>
                <p className="mt-1 font-serif text-3xl text-[#F4EFE6] tabular-nums">
                  {publicPhotographs.length}
                </p>
                <p className="mt-1 font-mono text-[11px] text-[#A89F91] tabular-nums">
                  of {allPhotographs.length} total records
                </p>
              </div>
              <div className="rounded-sm border border-[rgba(244,239,230,0.1)] bg-[#141210] p-4">
                <p className="font-mono text-[10px] tracking-[0.18em] text-[#A89F91] uppercase">
                  Event Albums
                </p>
                <p className="mt-1 font-serif text-3xl text-[#F4EFE6] tabular-nums">
                  {albums.length}
                </p>
                <p className="mt-1 font-mono text-[11px] text-[#A89F91] tabular-nums">
                  {albums.filter((a) => a.isPrivate).length} private albums
                </p>
              </div>
              <div className="rounded-sm border border-[rgba(244,239,230,0.1)] bg-[#141210] p-4">
                <p className="font-mono text-[10px] tracking-[0.18em] text-[#A89F91] uppercase">
                  Categories
                </p>
                <p className="mt-1 font-serif text-3xl text-[#F4EFE6] tabular-nums">
                  {categories.length}
                </p>
                <p className="mt-1 font-mono text-[11px] text-[#A89F91]">
                  Live taxonomy
                </p>
              </div>
              <div className="rounded-sm border border-[rgba(244,239,230,0.1)] bg-[#141210] p-4">
                <p className="font-mono text-[10px] tracking-[0.18em] text-[#A89F91] uppercase">
                  Archive Opens
                </p>
                <p className="mt-1 font-serif text-3xl text-[#D4A359] tabular-nums">
                  {archiveOpenCount.toLocaleString()}
                </p>
                <p className="mt-1 font-mono text-[11px] text-[#A89F91]">
                  Total visitor sessions
                </p>
              </div>
              <div className="rounded-sm border border-[rgba(244,239,230,0.1)] bg-[#141210] p-4">
                <p className="font-mono text-[10px] tracking-[0.18em] text-[#A89F91] uppercase">
                  Open Requests
                </p>
                <p className="mt-1 font-serif text-3xl text-[#D4A359] tabular-nums">
                  {openRequestsCount}
                </p>
                <p className="mt-1 flex items-center gap-1 font-mono text-[11px] text-emerald-300">
                  <ShieldCheck className="h-3 w-3 shrink-0" />
                  <span className="truncate">{user.email}</span>
                </p>
              </div>
            </div>

            {/* Navigation Tabs */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[rgba(244,239,230,0.12)] pb-3">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('photographs');
                    setFeedback(null);
                  }}
                  className={`cursor-pointer whitespace-nowrap rounded-sm px-4 py-2 font-mono text-xs tracking-[0.12em] uppercase transition-colors ${
                    activeTab === 'photographs'
                      ? 'bg-[#D4A359] font-semibold text-[#0B0A09]'
                      : 'border border-[rgba(244,239,230,0.14)] text-[#A89F91] hover:text-[#F4EFE6]'
                  }`}
                >
                  Photographs ({allPhotographs.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('albums');
                    setFeedback(null);
                  }}
                  className={`cursor-pointer whitespace-nowrap rounded-sm px-4 py-2 font-mono text-xs tracking-[0.12em] uppercase transition-colors ${
                    activeTab === 'albums'
                      ? 'bg-[#D4A359] font-semibold text-[#0B0A09]'
                      : 'border border-[rgba(244,239,230,0.14)] text-[#A89F91] hover:text-[#F4EFE6]'
                  }`}
                >
                  Albums ({albums.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('categories');
                    setFeedback(null);
                  }}
                  className={`cursor-pointer whitespace-nowrap rounded-sm px-4 py-2 font-mono text-xs tracking-[0.12em] uppercase transition-colors ${
                    activeTab === 'categories'
                      ? 'bg-[#D4A359] font-semibold text-[#0B0A09]'
                      : 'border border-[rgba(244,239,230,0.14)] text-[#A89F91] hover:text-[#F4EFE6]'
                  }`}
                >
                  Categories ({categories.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('cover');
                    setFeedback(null);
                  }}
                  className={`cursor-pointer whitespace-nowrap rounded-sm px-4 py-2 font-mono text-xs tracking-[0.12em] uppercase transition-colors ${
                    activeTab === 'cover'
                      ? 'bg-[#D4A359] font-semibold text-[#0B0A09]'
                      : 'border border-[rgba(244,239,230,0.14)] text-[#A89F91] hover:text-[#F4EFE6]'
                  }`}
                >
                  Cover Page
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('requests');
                    setFeedback(null);
                  }}
                  className={`cursor-pointer whitespace-nowrap rounded-sm px-4 py-2 font-mono text-xs tracking-[0.12em] uppercase transition-colors ${
                    activeTab === 'requests'
                      ? 'bg-[#D4A359] font-semibold text-[#0B0A09]'
                      : 'border border-[rgba(244,239,230,0.14)] text-[#A89F91] hover:text-[#F4EFE6]'
                  }`}
                >
                  Requests ({openRequestsCount} open)
                </button>
              </div>
            </div>

            {feedback && (
              <div
                role="status"
                className={`flex flex-wrap items-center justify-between gap-3 rounded-sm border px-5 py-3 text-xs ${
                  feedback.type === 'ok'
                    ? 'border-[#D4A359]/40 bg-[#D4A359]/10 text-[#F4EFE6]'
                    : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                }`}
              >
                <span className="leading-relaxed">{feedback.msg}</span>
                {feedback.type === 'err' &&
                  feedback.msg.toLowerCase().includes('quota') && (
                    <a
                      href={FIRESTORE_UPGRADE_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-sm border border-amber-400/40 px-3 py-1 font-mono text-[11px] text-amber-200 uppercase hover:border-amber-300"
                    >
                      <span>Open Firebase Console</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
              </div>
            )}

            {/* PHOTOGRAPHS TAB */}
            {activeTab === 'photographs' && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-2">
                    {(['all', 'published', 'hidden'] as PhotoFilter[]).map((flt) => (
                      <button
                        key={flt}
                        type="button"
                        onClick={() => {
                          setPhotoFilter(flt);
                          setAdminPhotosLimit(50);
                        }}
                        className={`cursor-pointer rounded-sm border px-3 py-1.5 font-mono text-[11px] uppercase transition-colors ${
                          photoFilter === flt
                            ? 'border-[#D4A359] bg-[#D4A359]/15 text-[#D4A359]'
                            : 'border-[rgba(244,239,230,0.14)] text-[#A89F91] hover:text-[#F4EFE6]'
                        }`}
                      >
                        {flt === 'all'
                          ? 'All Frames'
                          : flt === 'published'
                          ? 'Publicly Visible'
                          : 'Unpublished / Private'}
                      </button>
                    ))}

                    {albums.length > 0 && (
                      <select
                        aria-label="Filter photographs by album"
                        value={photoAlbumFilter}
                        onChange={(e) => {
                          setPhotoAlbumFilter(e.target.value);
                          setConfirmAlbumDeleteId(null);
                          setConfirmBulkDelete(false);
                          setAdminPhotosLimit(50);
                        }}
                        className="max-w-[240px] rounded-sm border border-[rgba(244,239,230,0.18)] bg-[#141210] px-3 py-1.5 font-mono text-[11px] text-[#F4EFE6] focus:border-[#D4A359] focus:outline-none"
                      >
                        <option value="all">
                          All Albums ({allPhotographs.length})
                        </option>
                        {albums.map((alb) => (
                          <option key={alb.id} value={alb.id}>
                            {alb.title} ({photoCountByAlbumId.get(alb.id) ?? 0})
                          </option>
                        ))}
                      </select>
                    )}

                    {selectedAlbumForDeletion &&
                      selectedAlbumTotalPhotos.length > 0 &&
                      (confirmAlbumDeleteId === selectedAlbumForDeletion.id ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[11px] text-amber-300">
                            Delete all {selectedAlbumTotalPhotos.length} in &ldquo;
                            {selectedAlbumForDeletion.title}&rdquo;?
                          </span>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runDeletePhotosInAlbum(selectedAlbumForDeletion.id)
                            }
                            className="inline-flex cursor-pointer items-center gap-1 rounded-sm border border-amber-400 bg-amber-500/20 px-2.5 py-1.5 font-mono text-[11px] font-semibold text-amber-200 uppercase hover:bg-amber-500/30 disabled:opacity-45"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>
                              Confirm ({selectedAlbumTotalPhotos.length})
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setConfirmAlbumDeleteId(null)}
                            className="cursor-pointer rounded-sm border border-[rgba(244,239,230,0.18)] px-2.5 py-1.5 font-mono text-[11px] text-[#A89F91] uppercase hover:text-[#F4EFE6]"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            setConfirmAlbumDeleteId(selectedAlbumForDeletion.id)
                          }
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-sm border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 font-mono text-[11px] text-amber-300 uppercase hover:border-amber-400 hover:bg-amber-500/20 disabled:opacity-45"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>
                            Delete Album Photos ({selectedAlbumTotalPhotos.length})
                          </span>
                        </button>
                      ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={albums.length === 0 || categories.length === 0 || busy}
                      onClick={() =>
                        showBulkForm ? setShowBulkForm(false) : openBulkUploadForm()
                      }
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-sm border px-4 py-2 font-mono text-xs font-semibold tracking-[0.1em] uppercase transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                        showBulkForm
                          ? 'border-[#D4A359] bg-[#D4A359]/15 text-[#D4A359]'
                          : 'border-[rgba(244,239,230,0.24)] bg-[#141210] text-[#F4EFE6] hover:border-[#D4A359]'
                      }`}
                    >
                      <Layers className="h-4 w-4" />
                      <span>{showBulkForm ? 'Close Bulk Upload' : 'Bulk Upload'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={albums.length === 0 || categories.length === 0 || busy}
                      onClick={() =>
                        showPhotoForm ? setShowPhotoForm(false) : openNewPhotoForm()
                      }
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-sm bg-[#D4A359] px-4 py-2 font-mono text-xs font-semibold tracking-[0.1em] text-[#0B0A09] uppercase hover:bg-[#E2B46A] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <ImagePlus className="h-4 w-4" />
                      <span>{showPhotoForm ? 'Cancel' : 'Upload Photo / Video'}</span>
                    </button>
                  </div>
                </div>

                {(albums.length === 0 || categories.length === 0) && (
                  <p className="rounded-sm border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-300">
                    Create at least one category and one event album first before uploading
                    photographs or videos.
                  </p>
                )}

                {showPhotoForm && (
                  <form
                    onSubmit={handleSavePhoto}
                    className="space-y-4 rounded-sm border border-[#D4A359]/35 bg-[#141210] p-6"
                  >
                    <p className="font-serif text-2xl text-[#F4EFE6]">
                      {editingPhoto
                        ? `Edit Archive Plate: ${editingPhoto.accessionNo}`
                        : 'Upload New Archival Photo or Video'}
                    </p>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      <div>
                        <label className="block text-xs text-[#D8D0C5]">
                          Title (Auto-matched to Category)
                        </label>
                        <div className="mt-1.5 flex min-h-[38px] items-center rounded-sm border border-[rgba(244,239,230,0.12)] bg-[#0B0A09]/70 px-3 py-2 text-sm text-[#D4A359]">
                          {selectedPhotoCategoryName || 'Select a category'}
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs text-[#D8D0C5]">
                          Photographer Credit
                        </label>
                        <input
                          type="text"
                          maxLength={120}
                          value={photographer}
                          onChange={(e) => setPhotographer(e.target.value)}
                          placeholder="e.g., KV Dahod Photography Club"
                          className="mt-1.5 w-full rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#0B0A09] px-3 py-2 text-sm text-[#F4EFE6]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[#D8D0C5]">Category</label>
                        <select
                          required
                          value={photoCategoryId}
                          onChange={(e) => setPhotoCategoryId(e.target.value)}
                          className="mt-1.5 w-full rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#0B0A09] px-3 py-2 text-sm text-[#F4EFE6]"
                        >
                          {categories.map((cat) => (
                            <option key={cat.id} value={cat.id}>
                              {cat.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-[#D8D0C5]">Event Album</label>
                        <select
                          required
                          value={photoAlbumId}
                          onChange={(e) => setPhotoAlbumId(e.target.value)}
                          className="mt-1.5 w-full rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#0B0A09] px-3 py-2 text-sm text-[#F4EFE6]"
                        >
                          {albums.map((alb) => (
                            <option key={alb.id} value={alb.id}>
                              {alb.title} {alb.isPrivate ? '(Private)' : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-[#D8D0C5]">
                          Captured Date
                        </label>
                        <input
                          type="text"
                          maxLength={40}
                          value={capturedDate}
                          onChange={(e) => setCapturedDate(e.target.value)}
                          placeholder="e.g., 14 Feb 2026"
                          className="mt-1.5 w-full rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#0B0A09] px-3 py-2 text-sm text-[#F4EFE6]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[#D8D0C5]">
                          Aspect Ratio
                        </label>
                        <select
                          value={aspectRatio}
                          onChange={(e) =>
                            setAspectRatio(e.target.value as '16:9' | '4:3' | '3:4')
                          }
                          className="mt-1.5 w-full rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#0B0A09] px-3 py-2 text-sm text-[#F4EFE6]"
                        >
                          <option value="4:3">4:3 (Landscape)</option>
                          <option value="16:9">16:9 (Widescreen)</option>
                          <option value="3:4">3:4 (Portrait)</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs text-[#D8D0C5]">Caption</label>
                        <textarea
                          rows={2}
                          required
                          maxLength={1000}
                          value={photoCaption}
                          onChange={(e) => setPhotoCaption(e.target.value)}
                          placeholder="Context about the photograph..."
                          className="mt-1.5 w-full rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#0B0A09] px-3 py-2 text-sm text-[#F4EFE6]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[#D8D0C5]">
                          Camera Notes (Optional)
                        </label>
                        <input
                          type="text"
                          maxLength={140}
                          value={cameraSpecs}
                          onChange={(e) => setCameraSpecs(e.target.value)}
                          placeholder="e.g., 35mm · f/2.8 · 1/250s"
                          className="mt-1.5 w-full rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#0B0A09] px-3 py-2 text-sm text-[#F4EFE6]"
                        />
                      </div>
                    </div>

                    {!editingPhoto && (
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                          <label className="block text-xs text-[#D8D0C5]">
                            Upload Photo or Video (JPEG, PNG, WebP, MP4, WebM, MOV)
                          </label>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime,video/x-m4v,.mp4,.webm,.mov,.m4v"
                            onChange={handleFileUpload}
                            className="mt-1.5 block w-full text-xs text-[#A89F91] file:mr-3 file:rounded-sm file:border-0 file:bg-[#26221E] file:px-3 file:py-1.5 file:text-xs file:text-[#F4EFE6]"
                          />
                          {compressedDataUrl && (
                            <p className="mt-1.5 text-[11px] text-emerald-300">
                              Image compressed and ready for archival upload.
                            </p>
                          )}
                          {pendingVideoFile && pendingVideoPreviewUrl && (
                            <div className="mt-2.5 space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-emerald-300">
                                <span className="flex items-center gap-1.5">
                                  <Film className="h-3.5 w-3.5" />
                                  <span>
                                    Video ready ({formatBytesLabel(pendingVideoFile.sizeBytes)}
                                    {pendingVideoFile.durationSec > 0
                                      ? ` · ${Math.round(pendingVideoFile.durationSec)}s`
                                      : ''}
                                    )
                                  </span>
                                </span>
                                <button
                                  type="button"
                                  onClick={clearPendingVideo}
                                  className="cursor-pointer font-mono text-[10px] text-[#A89F91] uppercase underline-offset-2 hover:text-amber-300 hover:underline"
                                >
                                  Clear Video
                                </button>
                              </div>
                              <video
                                src={pendingVideoPreviewUrl}
                                controls
                                muted
                                playsInline
                                className="h-28 w-48 rounded-sm border border-[rgba(244,239,230,0.14)] bg-black object-cover"
                              />
                              <p className="font-mono text-[10px] text-[#A89F91]">
                                Est. Firestore usage: ~
                                {estimateChunkedVideoWriteUnits(
                                  pendingVideoFile.sizeBytes
                                ).toLocaleString()}{' '}
                                / 40,000 daily write units.
                                {pendingVideoFile.sizeBytes > 4_000_000
                                  ? ' Tip: Paste an HTTPS video URL instead to use only 1 write unit.'
                                  : ''}
                              </p>
                            </div>
                          )}
                          {!compressedDataUrl &&
                            !pendingVideoFile &&
                            imageUrlInput.trim().startsWith('https://') &&
                            inferMediaTypeFromUrl(imageUrlInput) === 'video' && (
                              <div className="mt-2.5 space-y-1.5">
                                <p className="flex items-center gap-1.5 text-[11px] text-emerald-300">
                                  <Film className="h-3.5 w-3.5" />
                                  <span>HTTPS video link ready</span>
                                </p>
                                <video
                                  src={imageUrlInput.trim()}
                                  controls
                                  muted
                                  playsInline
                                  onLoadedMetadata={(e) =>
                                    setAspectRatio(
                                      detectAspectRatio(
                                        e.currentTarget.videoWidth,
                                        e.currentTarget.videoHeight
                                      )
                                    )
                                  }
                                  className="h-28 w-48 rounded-sm border border-[rgba(244,239,230,0.14)] bg-black object-cover"
                                />
                              </div>
                            )}
                        </div>
                        <div>
                          <label className="block text-xs text-[#D8D0C5]">
                            Or Paste Free HTTPS Image / Video URL
                          </label>
                          <input
                            type="url"
                            value={imageUrlInput}
                            onChange={(e) => {
                              setImageUrlInput(e.target.value);
                              if (e.target.value.trim()) {
                                setCompressedDataUrl('');
                                clearPendingVideo();
                              }
                            }}
                            placeholder="https://... (.jpg, .png, .mp4, .webm)"
                            className="mt-1.5 w-full rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#0B0A09] px-3 py-2 text-sm text-[#F4EFE6]"
                          />
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-6 pt-1 text-xs">
                      <label className="flex cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          checked={approveImmediately}
                          onChange={(e) => setApproveImmediately(e.target.checked)}
                          className="accent-[#D4A359]"
                        />
                        <span>Approved</span>
                      </label>
                      <label className="flex cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          checked={publishImmediately}
                          onChange={(e) => setPublishImmediately(e.target.checked)}
                          className="accent-[#D4A359]"
                        />
                        <span>Published publicly</span>
                      </label>
                      <label className="flex cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          checked={allowDownload}
                          onChange={(e) => setAllowDownload(e.target.checked)}
                          className="accent-[#D4A359]"
                        />
                        <span>Permit download</span>
                      </label>
                    </div>

                    <button
                      type="submit"
                      disabled={busy}
                      className="cursor-pointer rounded-sm bg-[#D4A359] px-5 py-2 font-mono text-xs font-semibold tracking-[0.12em] text-[#0B0A09] uppercase hover:bg-[#E2B46A] disabled:opacity-50"
                    >
                      {busy
                        ? singleUploadStatus || 'Saving to Database...'
                        : editingPhoto
                        ? 'Update Record'
                        : pendingVideoFile ||
                          inferMediaTypeFromUrl(imageUrlInput) === 'video'
                        ? 'Save Video'
                        : 'Save Photograph'}
                    </button>
                  </form>
                )}

                {showBulkForm && (
                  <form
                    onSubmit={handleBulkUploadSubmit}
                    className="space-y-6 rounded-sm border border-[#D4A359]/35 bg-[#141210] p-6"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-mono text-[10px] tracking-[0.2em] text-[#D4A359] uppercase">
                          Batch Archival Ingestion
                        </p>
                        <h3 className="mt-1 font-serif text-2xl text-[#F4EFE6]">
                          Bulk Upload Photos &amp; Videos
                        </h3>
                        <p className="mt-1 text-xs text-[#A89F91]">
                          Select or drop as many JPEG, PNG, or WebP images and MP4, WebM,
                          MOV, or M4V videos as you want, or paste HTTPS media links.
                          Each item receives a sequential accession number.
                        </p>
                      </div>
                      {bulkQueue.length > 0 && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            bulkQueue.forEach((item) => {
                              if (item.objectPreviewUrl) {
                                revokeObjectUrl(item.objectPreviewUrl);
                              }
                            });
                            setBulkQueue([]);
                            setBulkQueueLimit(40);
                          }}
                          className="cursor-pointer rounded-sm border border-[rgba(244,239,230,0.16)] px-3 py-1.5 font-mono text-[11px] text-[#A89F91] uppercase hover:border-amber-400 hover:text-amber-300 disabled:opacity-45"
                        >
                          Clear Queue ({bulkQueue.length})
                        </button>
                      )}
                    </div>

                    {/* Batch Metadata */}
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      <div>
                        <label className="block text-xs text-[#D8D0C5]">Category</label>
                        <select
                          required
                          value={bulkCategoryId}
                          onChange={(e) => setBulkCategoryId(e.target.value)}
                          className="mt-1.5 w-full rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#0B0A09] px-3 py-2 text-sm text-[#F4EFE6]"
                        >
                          {categories.map((cat) => (
                            <option key={cat.id} value={cat.id}>
                              {cat.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-[#D8D0C5]">Event Album</label>
                        <select
                          required
                          value={bulkAlbumId}
                          onChange={(e) => setBulkAlbumId(e.target.value)}
                          className="mt-1.5 w-full rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#0B0A09] px-3 py-2 text-sm text-[#F4EFE6]"
                        >
                          {albums.map((alb) => (
                            <option key={alb.id} value={alb.id}>
                              {alb.title} {alb.isPrivate ? '(Private)' : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-[#D8D0C5]">
                          Photographer Credit
                        </label>
                        <input
                          type="text"
                          maxLength={120}
                          value={bulkPhotographer}
                          onChange={(e) => setBulkPhotographer(e.target.value)}
                          placeholder="KV Dahod Photography Club"
                          className="mt-1.5 w-full rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#0B0A09] px-3 py-2 text-sm text-[#F4EFE6]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[#D8D0C5]">
                          Captured Date (Optional)
                        </label>
                        <input
                          type="text"
                          maxLength={40}
                          value={bulkCapturedDate}
                          onChange={(e) => setBulkCapturedDate(e.target.value)}
                          placeholder="Defaults to album event date"
                          className="mt-1.5 w-full rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#0B0A09] px-3 py-2 text-sm text-[#F4EFE6]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[#D8D0C5]">
                          Camera Notes (Optional)
                        </label>
                        <input
                          type="text"
                          maxLength={140}
                          value={bulkCameraSpecs}
                          onChange={(e) => setBulkCameraSpecs(e.target.value)}
                          placeholder="e.g., 35mm · f/2.8"
                          className="mt-1.5 w-full rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#0B0A09] px-3 py-2 text-sm text-[#F4EFE6]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[#D8D0C5]">
                          Default Batch Caption
                        </label>
                        <input
                          type="text"
                          maxLength={1000}
                          value={bulkDefaultCaption}
                          onChange={(e) => setBulkDefaultCaption(e.target.value)}
                          placeholder="Applied when item caption is blank"
                          className="mt-1.5 w-full rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#0B0A09] px-3 py-2 text-sm text-[#F4EFE6]"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-6 text-xs">
                      <label className="flex cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          checked={bulkApprove}
                          onChange={(e) => setBulkApprove(e.target.checked)}
                          className="accent-[#D4A359]"
                        />
                        <span>Approved</span>
                      </label>
                      <label className="flex cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          checked={bulkPublish}
                          onChange={(e) => setBulkPublish(e.target.checked)}
                          className="accent-[#D4A359]"
                        />
                        <span>Published publicly</span>
                      </label>
                      <label className="flex cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          checked={bulkDownload}
                          onChange={(e) => setBulkDownload(e.target.checked)}
                          className="accent-[#D4A359]"
                        />
                        <span>Permit download</span>
                      </label>
                    </div>

                    {/* Multi-file Dropzone + HTTPS URL Batch Input */}
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                      <div
                        onDragOver={(e) => {
                          e.preventDefault();
                          setBulkDragActive(true);
                        }}
                        onDragLeave={() => setBulkDragActive(false)}
                        onDrop={handleBulkDrop}
                        className={`flex flex-col items-center justify-center rounded-sm border border-dashed p-6 text-center transition-colors lg:col-span-7 ${
                          bulkDragActive
                            ? 'border-[#D4A359] bg-[#D4A359]/10'
                            : 'border-[rgba(244,239,230,0.22)] bg-[#0B0A09]'
                        }`}
                      >
                        <UploadCloud className="h-7 w-7 text-[#D4A359]" />
                        <p className="mt-2 font-serif text-lg text-[#F4EFE6]">
                          Drop multiple photos, videos, or a folder here
                        </p>
                        <p className="mt-1 text-xs text-[#A89F91]">
                          Upload 999+ images &amp; videos with zero count limits — select files or an entire folder
                        </p>
                        <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                          <label className="inline-flex cursor-pointer items-center gap-2 rounded-sm border border-[rgba(244,239,230,0.22)] bg-[#141210] px-4 py-2 font-mono text-xs text-[#F4EFE6] uppercase transition-colors hover:border-[#D4A359] hover:text-[#D4A359]">
                            <ImagePlus className="h-3.5 w-3.5" />
                            <span>Choose Files</span>
                            <input
                              type="file"
                              multiple
                              accept="image/*,video/mp4,video/webm,video/quicktime,video/x-m4v,.mp4,.webm,.mov,.m4v"
                              disabled={busy || Boolean(bulkCompressing)}
                              onChange={handleBulkFileSelect}
                              className="sr-only"
                            />
                          </label>
                          <label className="inline-flex cursor-pointer items-center gap-2 rounded-sm border border-[#D4A359]/40 bg-[#141210] px-4 py-2 font-mono text-xs text-[#D4A359] uppercase transition-colors hover:border-[#D4A359] hover:bg-[#D4A359]/10">
                            <FolderPlus className="h-3.5 w-3.5" />
                            <span>Choose Folder (999+)</span>
                            <input
                              type="file"
                              multiple
                              disabled={busy || Boolean(bulkCompressing)}
                              onChange={handleBulkFileSelect}
                              className="sr-only"
                              {...({
                                webkitdirectory: '',
                                directory: '',
                              } as React.InputHTMLAttributes<HTMLInputElement>)}
                            />
                          </label>
                        </div>
                        {bulkCompressing && (
                          <div className="mt-3 flex flex-wrap items-center justify-center gap-3">
                            <p className="font-mono text-xs text-[#D4A359] tabular-nums">
                              Preparing {Math.min(bulkCompressing.done + 1, bulkCompressing.total)} of{' '}
                              {bulkCompressing.total}...
                            </p>
                            <button
                              type="button"
                              disabled={bulkPrepStopping}
                              onClick={() => {
                                bulkPrepCancelRef.current = true;
                                setBulkPrepStopping(true);
                              }}
                              className="cursor-pointer rounded-sm border border-amber-500/40 px-2 py-0.5 font-mono text-[10px] text-amber-300 uppercase hover:border-amber-400 disabled:opacity-50"
                            >
                              {bulkPrepStopping ? 'Stopping...' : 'Stop'}
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-col justify-between rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#0B0A09] p-4 lg:col-span-5">
                        <div>
                          <label className="block text-xs text-[#D8D0C5]">
                            Or Paste Multiple HTTPS Image / Video URLs (one per line)
                          </label>
                          <textarea
                            rows={4}
                            value={bulkUrlList}
                            onChange={(e) => setBulkUrlList(e.target.value)}
                            placeholder={
                              'https://example.com/photo-1.jpg\nhttps://example.com/ceremony.mp4'
                            }
                            className="mt-2 w-full rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#141210] px-3 py-2 font-mono text-xs text-[#F4EFE6]"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={!bulkUrlList.trim() || busy}
                          onClick={handleAddBulkUrls}
                          className="mt-3 inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-sm border border-[rgba(244,239,230,0.2)] px-3 py-1.5 font-mono text-xs text-[#D8D0C5] uppercase hover:border-[#D4A359] hover:text-[#F4EFE6] disabled:opacity-45"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>Add URLs to Queue</span>
                        </button>
                      </div>
                    </div>

                    {/* Editable Queue Preview */}
                    {bulkQueue.length > 0 && (
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-mono text-[11px] tracking-[0.14em] text-[#D4A359] uppercase">
                            Queued Archive Items ({bulkQueue.length})
                          </p>
                          <p className="font-mono text-[11px] text-[#A89F91]">
                            Est. ~
                            {bulkQueue
                              .reduce((sum, q) => {
                                if (q.videoFile && !q.videoFile.inlineDataUrl) {
                                  return (
                                    sum +
                                    estimateChunkedVideoWriteUnits(q.videoFile.sizeBytes)
                                  );
                                }
                                return (
                                  sum + Math.max(1, Math.ceil(q.imageUrl.length / 1024))
                                );
                              }, 0)
                              .toLocaleString()}{' '}
                            write units · Titles match "{selectedBulkCategoryName || 'Category'}"
                          </p>
                        </div>

                        <div className="max-h-96 space-y-2.5 overflow-y-auto pr-1">
                          {bulkQueue.slice(0, bulkQueueLimit).map((item, idx) => (
                            <div
                              key={item.queueId}
                              className={`flex flex-col gap-3 rounded-sm border p-3 sm:flex-row sm:items-center ${
                                item.error
                                  ? 'border-amber-500/45 bg-amber-500/5'
                                  : 'border-[rgba(244,239,230,0.12)] bg-[#0B0A09]'
                              }`}
                            >
                              {item.mediaType === 'video' ? (
                                <div className="relative h-16 w-20 shrink-0 overflow-hidden rounded-sm border border-[rgba(244,239,230,0.12)] bg-black">
                                  <video
                                    src={item.imageUrl}
                                    muted
                                    playsInline
                                    preload="metadata"
                                    className="h-full w-full object-cover"
                                  />
                                  <span className="pointer-events-none absolute bottom-1 left-1 inline-flex items-center gap-0.5 rounded-sm bg-black/80 px-1 py-0.5 font-mono text-[9px] text-[#D4A359] uppercase">
                                    <Play className="h-2.5 w-2.5 fill-current" />
                                    Video
                                  </span>
                                </div>
                              ) : (
                                <img
                                  src={item.imageUrl}
                                  alt={selectedBulkCategoryName || item.title}
                                  className="h-16 w-20 shrink-0 rounded-sm border border-[rgba(244,239,230,0.12)] object-cover"
                                />
                              )}
                              <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-12">
                                <div className="sm:col-span-5">
                                  <div className="rounded-sm border border-[rgba(244,239,230,0.1)] bg-[#141210] px-2.5 py-1.5 text-xs font-medium text-[#D4A359]">
                                    {selectedBulkCategoryName || item.title}
                                  </div>
                                  <p className="mt-1 truncate font-mono text-[10px] text-[#A89F91]">
                                    #{idx + 1} · {item.sourceLabel}
                                  </p>
                                </div>
                                <div className="sm:col-span-5">
                                  <input
                                    type="text"
                                    maxLength={1000}
                                    value={item.caption}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setBulkQueue((prev) =>
                                        prev.map((q) =>
                                          q.queueId === item.queueId
                                            ? { ...q, caption: val, error: undefined }
                                            : q
                                        )
                                      );
                                    }}
                                    aria-label={`Caption for queued item ${idx + 1}`}
                                    placeholder="Optional custom caption (uses batch caption if blank)"
                                    className="w-full rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#141210] px-2.5 py-1.5 text-xs text-[#F4EFE6]"
                                  />
                                  {item.error && (
                                    <p className="mt-1 text-[11px] text-amber-300">
                                      {item.error}
                                    </p>
                                  )}
                                </div>
                                <div className="flex items-center gap-2 sm:col-span-2">
                                  <select
                                    value={item.aspectRatio}
                                    onChange={(e) => {
                                      const val = e.target.value as '16:9' | '4:3' | '3:4';
                                      setBulkQueue((prev) =>
                                        prev.map((q) =>
                                          q.queueId === item.queueId
                                            ? { ...q, aspectRatio: val }
                                            : q
                                        )
                                      );
                                    }}
                                    aria-label={`Aspect ratio for queued photo ${idx + 1}`}
                                    className="w-full rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#141210] px-2 py-1.5 font-mono text-[11px] text-[#F4EFE6]"
                                  >
                                    <option value="4:3">4:3</option>
                                    <option value="16:9">16:9</option>
                                    <option value="3:4">3:4</option>
                                  </select>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => {
                                        if (item.objectPreviewUrl) {
                                          revokeObjectUrl(item.objectPreviewUrl);
                                        }
                                        setBulkQueue((prev) =>
                                          prev.filter((q) => q.queueId !== item.queueId)
                                        );
                                      }}
                                      aria-label={`Remove ${item.title} from queue`}
                                      className="shrink-0 cursor-pointer rounded-sm border border-[rgba(244,239,230,0.16)] p-1.5 text-[#A89F91] hover:border-amber-400 hover:text-amber-300 disabled:opacity-45"
                                    >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>

                        {bulkQueue.length > bulkQueueLimit && (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-[rgba(244,239,230,0.1)] bg-[#0B0A09] px-3 py-2 font-mono text-[11px] text-[#A89F91]">
                            <span>
                              Showing {Math.min(bulkQueueLimit, bulkQueue.length)} of{' '}
                              {bulkQueue.length} queued items (all {bulkQueue.length} will upload)
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setBulkQueueLimit((prev) => prev + 50)}
                                className="cursor-pointer rounded-sm border border-[rgba(244,239,230,0.18)] px-2.5 py-1 text-[#F4EFE6] hover:border-[#D4A359]"
                              >
                                Show 50 More
                              </button>
                              <button
                                type="button"
                                onClick={() => setBulkQueueLimit(bulkQueue.length)}
                                className="cursor-pointer rounded-sm border border-[#D4A359]/40 px-2.5 py-1 text-[#D4A359] hover:bg-[#D4A359]/10"
                              >
                                Show All
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Progress Bar */}
                    {bulkUploading && (
                      <div className="space-y-2 rounded-sm border border-[#D4A359]/30 bg-[#0B0A09] p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
                          <span className="text-[#D4A359]">
                            Uploading {Math.min(bulkUploading.completed + 1, bulkUploading.total)}{' '}
                            of {bulkUploading.total}
                            {bulkUploading.currentTitle
                              ? `: ${bulkUploading.currentTitle}`
                              : ''}
                          </span>
                          <div className="flex items-center gap-3">
                            <span className="tabular-nums text-[#A89F91]">
                              {Math.round(
                                (bulkUploading.completed / Math.max(bulkUploading.total, 1)) * 100
                              )}
                              %
                            </span>
                            <button
                              type="button"
                              disabled={bulkAbortRequested}
                              onClick={() => {
                                bulkCancelRef.current = true;
                                setBulkAbortRequested(true);
                              }}
                              className="cursor-pointer rounded-sm border border-amber-500/40 px-2.5 py-1 font-mono text-[10px] text-amber-300 uppercase hover:border-amber-400 hover:bg-amber-500/10 disabled:opacity-50"
                            >
                              {bulkAbortRequested ? 'Stopping...' : 'Stop Upload'}
                            </button>
                          </div>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[rgba(244,239,230,0.1)]">
                          <div
                            className="h-full bg-[#D4A359] transition-all duration-200"
                            style={{
                              width: `${Math.round(
                                (bulkUploading.completed / Math.max(bulkUploading.total, 1)) *
                                  100
                              )}%`,
                            }}
                          />
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <span className="font-mono text-[11px] text-[#A89F91]">
                        {bulkQueue.length === 0
                          ? 'Queue is empty — select files or paste URLs above.'
                          : `${bulkQueue.length} item${bulkQueue.length === 1 ? '' : 's'} ready to publish to the archive.`}
                      </span>
                      <button
                        type="submit"
                        disabled={busy || bulkQueue.length === 0 || Boolean(bulkCompressing)}
                        className="inline-flex cursor-pointer items-center gap-2 rounded-sm bg-[#D4A359] px-5 py-2.5 font-mono text-xs font-semibold tracking-[0.12em] text-[#0B0A09] uppercase hover:bg-[#E2B46A] disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <UploadCloud className="h-4 w-4" />
                        <span>
                          {bulkUploading
                            ? `Uploading (${bulkUploading.completed}/${bulkUploading.total})...`
                            : `Upload All (${bulkQueue.length})`}
                        </span>
                      </button>
                    </div>
                  </form>
                )}

                {(filteredPhotographs.length > 0 || selectedPhotoIds.length > 0) && (
                  <div className="space-y-3 rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#141210] px-5 py-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="inline-flex cursor-pointer items-center gap-2 font-mono text-xs text-[#F4EFE6]">
                          <input
                            type="checkbox"
                            checked={allVisibleSelected}
                            disabled={busy || filteredPhotographs.length === 0}
                            onChange={toggleSelectAllVisible}
                            className="h-4 w-4 accent-[#D4A359]"
                          />
                          <span>
                            {allVisibleSelected
                              ? `Deselect All (${filteredPhotographs.length})`
                              : `Select All (${filteredPhotographs.length})`}
                          </span>
                        </label>

                        {filteredPhotographs.length < allPhotographs.length &&
                          !allArchiveSelected && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={selectAllInArchive}
                              className="cursor-pointer rounded-sm border border-[rgba(244,239,230,0.16)] px-2.5 py-1 font-mono text-[11px] text-[#D4A359] hover:border-[#D4A359] disabled:opacity-45"
                            >
                              Select All Archive ({allPhotographs.length})
                            </button>
                          )}

                        {selectedPhotoIds.length > 0 && (
                          <>
                            <span className="font-mono text-[11px] font-semibold text-[#D4A359] tabular-nums">
                              {selectedPhotoIds.length} selected
                            </span>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={clearPhotoSelection}
                              className="cursor-pointer font-mono text-[11px] text-[#A89F91] underline underline-offset-2 hover:text-[#F4EFE6] disabled:opacity-45"
                            >
                              Clear Selection
                            </button>
                          </>
                        )}
                      </div>

                      {selectedPhotoIds.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runBulkPhotoUpdate(
                                { isPublished: true },
                                'Publishing selected frames',
                                'Published'
                              )
                            }
                            className="inline-flex cursor-pointer items-center gap-1 rounded-sm border border-[#D4A359]/50 bg-[#D4A359]/15 px-2.5 py-1.5 font-mono text-[11px] text-[#D4A359] uppercase hover:bg-[#D4A359]/25 disabled:opacity-45"
                          >
                            <Globe className="h-3.5 w-3.5" />
                            <span>Publish</span>
                          </button>

                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runBulkPhotoUpdate(
                                { isPublished: false },
                                'Unpublishing selected frames',
                                'Unpublished'
                              )
                            }
                            className="inline-flex cursor-pointer items-center gap-1 rounded-sm border border-[rgba(244,239,230,0.18)] bg-[#0B0A09] px-2.5 py-1.5 font-mono text-[11px] text-[#D8D0C5] uppercase hover:border-[#D4A359] disabled:opacity-45"
                          >
                            <EyeOff className="h-3.5 w-3.5" />
                            <span>Unpublish</span>
                          </button>

                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runBulkPhotoUpdate(
                                { isApproved: true },
                                'Approving selected frames',
                                'Approved'
                              )
                            }
                            className="inline-flex cursor-pointer items-center gap-1 rounded-sm border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 font-mono text-[11px] text-emerald-200 uppercase hover:bg-emerald-500/20 disabled:opacity-45"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>Approve</span>
                          </button>

                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runBulkPhotoUpdate(
                                { isApproved: false },
                                'Unapproving selected frames',
                                'Marked unapproved'
                              )
                            }
                            className="inline-flex cursor-pointer items-center gap-1 rounded-sm border border-[rgba(244,239,230,0.18)] bg-[#0B0A09] px-2.5 py-1.5 font-mono text-[11px] text-[#A89F91] uppercase hover:border-[#D4A359] disabled:opacity-45"
                          >
                            <EyeOff className="h-3.5 w-3.5" />
                            <span>Unapprove</span>
                          </button>

                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runBulkPhotoUpdate(
                                { downloadPermitted: true },
                                'Enabling downloads',
                                'Enabled downloads for'
                              )
                            }
                            className="inline-flex cursor-pointer items-center gap-1 rounded-sm border border-[rgba(244,239,230,0.18)] bg-[#0B0A09] px-2.5 py-1.5 font-mono text-[11px] text-[#D8D0C5] uppercase hover:border-[#D4A359] disabled:opacity-45"
                          >
                            <Download className="h-3.5 w-3.5 text-[#D4A359]" />
                            <span>Allow DL</span>
                          </button>

                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runBulkPhotoUpdate(
                                { downloadPermitted: false },
                                'Setting view-only permission',
                                'Set view-only for'
                              )
                            }
                            className="inline-flex cursor-pointer items-center gap-1 rounded-sm border border-[rgba(244,239,230,0.18)] bg-[#0B0A09] px-2.5 py-1.5 font-mono text-[11px] text-[#A89F91] uppercase hover:border-[#D4A359] disabled:opacity-45"
                          >
                            <Lock className="h-3.5 w-3.5" />
                            <span>View Only</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {selectedPhotoIds.length > 0 && (
                      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[rgba(244,239,230,0.08)] pt-3">
                        <div className="flex flex-wrap items-center gap-2">
                          {albums.length > 0 && (
                            <div className="flex items-center gap-1.5">
                              <select
                                aria-label="Move selected frames to album"
                                value={bulkMoveAlbumId}
                                disabled={busy}
                                onChange={(e) => setBulkMoveAlbumId(e.target.value)}
                                className="max-w-[200px] rounded-sm border border-[rgba(244,239,230,0.16)] bg-[#0B0A09] px-2.5 py-1.5 text-xs text-[#F4EFE6]"
                              >
                                {albums.map((alb) => (
                                  <option key={alb.id} value={alb.id}>
                                    {alb.title}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={busy || !bulkMoveAlbumId}
                                onClick={() => {
                                  const alb = albums.find(
                                    (a) => a.id === bulkMoveAlbumId
                                  );
                                  void runBulkPhotoUpdate(
                                    { albumId: bulkMoveAlbumId },
                                    'Moving selected frames to album',
                                    `Moved to "${alb?.title ?? 'album'}"`
                                  );
                                }}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-sm border border-[rgba(244,239,230,0.2)] bg-[#0B0A09] px-2.5 py-1.5 font-mono text-[11px] text-[#D8D0C5] uppercase hover:border-[#D4A359] hover:text-[#F4EFE6] disabled:opacity-45"
                              >
                                <FolderPlus className="h-3.5 w-3.5 text-[#D4A359]" />
                                <span>Move Album</span>
                              </button>
                            </div>
                          )}

                          {categories.length > 0 && (
                            <div className="flex items-center gap-1.5">
                              <select
                                aria-label="Change category for selected frames"
                                value={bulkMoveCategoryId}
                                disabled={busy}
                                onChange={(e) => setBulkMoveCategoryId(e.target.value)}
                                className="max-w-[180px] rounded-sm border border-[rgba(244,239,230,0.16)] bg-[#0B0A09] px-2.5 py-1.5 text-xs text-[#F4EFE6]"
                              >
                                {categories.map((cat) => (
                                  <option key={cat.id} value={cat.id}>
                                    {cat.name}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={busy || !bulkMoveCategoryId}
                                onClick={() => {
                                  const cat = categories.find(
                                    (c) => c.id === bulkMoveCategoryId
                                  );
                                  void runBulkPhotoUpdate(
                                    { categoryId: bulkMoveCategoryId },
                                    'Updating category for selected frames',
                                    `Set category "${cat?.name ?? 'category'}" for`
                                  );
                                }}
                                className="cursor-pointer rounded-sm border border-[rgba(244,239,230,0.2)] bg-[#0B0A09] px-2.5 py-1.5 font-mono text-[11px] text-[#D8D0C5] uppercase hover:border-[#D4A359] hover:text-[#F4EFE6] disabled:opacity-45"
                              >
                                Set Category
                              </button>
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {confirmBulkDelete ? (
                            <>
                              <span className="font-mono text-[11px] text-amber-300">
                                Permanently delete {selectedPhotoIds.length} item
                                {selectedPhotoIds.length === 1 ? '' : 's'}?
                              </span>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void runBulkPhotoDelete()}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-sm border border-amber-400 bg-amber-500/20 px-3 py-1.5 font-mono text-[11px] font-semibold text-amber-200 uppercase hover:bg-amber-500/30 disabled:opacity-45"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>Confirm Delete ({selectedPhotoIds.length})</span>
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => setConfirmBulkDelete(false)}
                                className="cursor-pointer rounded-sm border border-[rgba(244,239,230,0.18)] px-2.5 py-1.5 font-mono text-[11px] text-[#A89F91] uppercase hover:text-[#F4EFE6]"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setConfirmBulkDelete(true)}
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-sm border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 font-mono text-[11px] text-amber-300 uppercase hover:border-amber-400 hover:bg-amber-500/20 disabled:opacity-45"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Delete Selected ({selectedPhotoIds.length})</span>
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {bulkActionProgress && (
                      <div className="space-y-1.5 border-t border-[rgba(244,239,230,0.08)] pt-2.5">
                        <div className="flex items-center justify-between font-mono text-[11px]">
                          <span className="text-[#D4A359]">
                            {bulkActionProgress.label}...
                          </span>
                          <span className="text-[#A89F91] tabular-nums">
                            {bulkActionProgress.done} / {bulkActionProgress.total}
                          </span>
                        </div>
                        <div className="h-1 w-full overflow-hidden rounded-full bg-[rgba(244,239,230,0.1)]">
                          <div
                            className="h-full bg-[#D4A359] transition-all duration-200"
                            style={{
                              width: `${Math.round(
                                (bulkActionProgress.done /
                                  Math.max(bulkActionProgress.total, 1)) *
                                  100
                              )}%`,
                            }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {filteredPhotographs.length === 0 ? (
                  <p className="rounded-sm border border-[rgba(244,239,230,0.08)] bg-[#141210] p-10 text-center text-xs text-[#A89F91]">
                    No photographs match this filter.
                  </p>
                ) : (
                  <div className="space-y-4">
                    <div className="divide-y divide-[rgba(244,239,230,0.08)] rounded-sm border border-[rgba(244,239,230,0.1)] bg-[#141210]">
                      {filteredPhotographs.slice(0, adminPhotosLimit).map((photo) => {
                      const isPublic =
                        photo.isApproved && photo.isPublished && !photo.albumIsPrivate;
                      const isSelected = selectedIdSet.has(photo.id);
                      return (
                        <div
                          key={photo.id}
                          className={`flex flex-col justify-between gap-4 px-5 py-4 transition-colors lg:flex-row lg:items-center ${
                            isSelected ? 'bg-[#D4A359]/10' : ''
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-4">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              disabled={busy}
                              onChange={() => toggleSelectPhoto(photo.id)}
                              aria-label={`Select ${photo.accessionNo}`}
                              className="h-4 w-4 shrink-0 cursor-pointer accent-[#D4A359]"
                            />
                            {photo.imageUrl && (
                              <div className="h-16 w-20 shrink-0 overflow-hidden rounded-sm border border-[rgba(244,239,230,0.12)] bg-black">
                                <ArchivalMedia photo={photo} />
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums">
                                <span className="text-[#D4A359]">{photo.accessionNo}</span>
                                {isVideoMedia(photo) && (
                                  <span className="rounded-sm border border-[#D4A359]/40 bg-[#D4A359]/10 px-1.5 py-0.5 text-[10px] text-[#D4A359] uppercase">
                                    Video
                                  </span>
                                )}
                                <span>·</span>
                                <span
                                  className={
                                    isPublic ? 'text-emerald-300' : 'text-amber-300'
                                  }
                                >
                                  {isPublic
                                    ? 'Publicly Visible'
                                    : photo.albumIsPrivate
                                    ? 'Private Album'
                                    : !photo.isApproved
                                    ? 'Unapproved'
                                    : 'Unpublished'}
                                </span>
                              </div>
                              <p className="mt-1 truncate font-serif text-lg text-[#F4EFE6]">
                                {photo.title}
                              </p>
                              <p className="truncate text-xs text-[#A89F91]">
                                {albumTitleById.get(photo.albumId) ?? 'Archive Album'} ·{' '}
                                {photo.photographer} · {photo.capturedDate}
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                const res = await togglePhotoApproval(photo.id);
                                showResult(
                                  res,
                                  `Updated approval status for ${photo.accessionNo}.`
                                );
                                setBusy(false);
                              }}
                              className={`inline-flex cursor-pointer items-center gap-1 rounded-sm border px-2.5 py-1.5 text-xs ${
                                photo.isApproved
                                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                                  : 'border-[rgba(244,239,230,0.16)] bg-[#0B0A09] text-[#A89F91]'
                              }`}
                            >
                              {photo.isApproved ? (
                                <Eye className="h-3.5 w-3.5" />
                              ) : (
                                <EyeOff className="h-3.5 w-3.5" />
                              )}
                              <span>{photo.isApproved ? 'Approved' : 'Approve'}</span>
                            </button>

                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                const res = await togglePhotoPublished(photo.id);
                                showResult(
                                  res,
                                  `Updated publish status for ${photo.accessionNo}.`
                                );
                                setBusy(false);
                              }}
                              className={`inline-flex cursor-pointer items-center gap-1 rounded-sm border px-2.5 py-1.5 text-xs ${
                                photo.isPublished
                                  ? 'border-[#D4A359]/50 bg-[#D4A359]/15 text-[#D4A359]'
                                  : 'border-[rgba(244,239,230,0.16)] bg-[#0B0A09] text-[#A89F91]'
                              }`}
                            >
                              <Globe className="h-3.5 w-3.5" />
                              <span>
                                {photo.isPublished ? 'Published' : 'Unpublished'}
                              </span>
                            </button>

                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                const res = await togglePhotoDownload(photo.id);
                                showResult(
                                  res,
                                  `Updated download permission for ${photo.accessionNo}.`
                                );
                                setBusy(false);
                              }}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-sm border border-[rgba(244,239,230,0.16)] bg-[#0B0A09] px-2.5 py-1.5 text-xs text-[#D8D0C5] hover:border-[#D4A359]"
                            >
                              {photo.downloadPermitted ? (
                                <Download className="h-3.5 w-3.5 text-[#D4A359]" />
                              ) : (
                                <Lock className="h-3.5 w-3.5 text-[#A89F91]" />
                              )}
                              <span>{photo.downloadPermitted ? 'DL On' : 'View Only'}</span>
                            </button>

                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => openEditPhotoForm(photo)}
                              aria-label={`Edit ${photo.title}`}
                              className="cursor-pointer rounded-sm border border-[rgba(244,239,230,0.16)] p-2 text-[#A89F91] hover:border-[#D4A359] hover:text-[#F4EFE6]"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>

                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                const res = await deletePhotograph(photo.id);
                                showResult(
                                  res,
                                  `Deleted photograph ${photo.accessionNo}.`
                                );
                                setBusy(false);
                              }}
                              aria-label={`Delete ${photo.title}`}
                              className="cursor-pointer rounded-sm border border-[rgba(244,239,230,0.16)] p-2 text-[#A89F91] hover:border-amber-400 hover:text-amber-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                    </div>
                    {filteredPhotographs.length > adminPhotosLimit && (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-[rgba(244,239,230,0.12)] bg-[#141210] px-5 py-3 font-mono text-xs text-[#A89F91]">
                        <span>
                          Showing {Math.min(adminPhotosLimit, filteredPhotographs.length)} of{' '}
                          {filteredPhotographs.length} plates
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setAdminPhotosLimit((prev) => prev + 50)}
                            className="cursor-pointer rounded-sm border border-[rgba(244,239,230,0.2)] px-3 py-1.5 text-[11px] text-[#F4EFE6] uppercase hover:border-[#D4A359]"
                          >
                            Load 50 More
                          </button>
                          <button
                            type="button"
                            onClick={() => setAdminPhotosLimit(filteredPhotographs.length)}
                            className="cursor-pointer rounded-sm border border-[#D4A359]/40 px-3 py-1.5 text-[11px] text-[#D4A359] uppercase hover:bg-[#D4A359]/10"
                          >
                            Show All ({filteredPhotographs.length})
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* ALBUMS TAB */}
            {activeTab === 'albums' && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <p className="text-xs leading-relaxed text-[#A89F91]">
                    Organize photographs into school event albums. Private albums are
                    strictly hidden from public visitors.
                  </p>
                  <button
                    type="button"
                    disabled={categories.length === 0}
                    onClick={() =>
                      showAlbumForm ? setShowAlbumForm(false) : openNewAlbumForm()
                    }
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-sm bg-[#D4A359] px-4 py-2 font-mono text-xs font-semibold tracking-[0.1em] text-[#0B0A09] uppercase hover:bg-[#E2B46A] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{showAlbumForm ? 'Cancel' : 'Create Album'}</span>
                  </button>
                </div>

                {categories.length === 0 && (
                  <p className="rounded-sm border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-300">
                    Create at least one category first before creating an album.
                  </p>
                )}

                {showAlbumForm && (
                  <form
                    onSubmit={handleSaveAlbum}
                    className="space-y-4 rounded-sm border border-[#D4A359]/35 bg-[#141210] p-6"
                  >
                    <p className="font-serif text-2xl text-[#F4EFE6]">
                      {editingAlbum
                        ? `Edit Album: ${editingAlbum.title}`
                        : 'New School Event Album'}
                    </p>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs text-[#D8D0C5]">
                          Event Album Title
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={140}
                          value={albTitle}
                          onChange={(e) => setAlbTitle(e.target.value)}
                          placeholder="e.g., Annual Day 2026"
                          className="mt-1.5 w-full rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#0B0A09] px-3 py-2 text-sm text-[#F4EFE6]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[#D8D0C5]">Category</label>
                        <select
                          required
                          value={albCategoryId}
                          onChange={(e) => setAlbCategoryId(e.target.value)}
                          className="mt-1.5 w-full rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#0B0A09] px-3 py-2 text-sm text-[#F4EFE6]"
                        >
                          {categories.map((cat) => (
                            <option key={cat.id} value={cat.id}>
                              {cat.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-[#D8D0C5]">Event Date</label>
                        <input
                          type="text"
                          required
                          maxLength={40}
                          value={albDate}
                          onChange={(e) => setAlbDate(e.target.value)}
                          placeholder="e.g., 14 Feb 2026"
                          className="mt-1.5 w-full rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#0B0A09] px-3 py-2 text-sm text-[#F4EFE6]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[#D8D0C5]">
                          Campus Location
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={140}
                          value={albLocation}
                          onChange={(e) => setAlbLocation(e.target.value)}
                          placeholder="e.g., Main Auditorium"
                          className="mt-1.5 w-full rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#0B0A09] px-3 py-2 text-sm text-[#F4EFE6]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs text-[#D8D0C5]">
                        Event Description
                      </label>
                      <textarea
                        rows={2}
                        required
                        maxLength={1000}
                        value={albDesc}
                        onChange={(e) => setAlbDesc(e.target.value)}
                        placeholder="Overview of this event monograph..."
                        className="mt-1.5 w-full rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#0B0A09] px-3 py-2 text-sm text-[#F4EFE6]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs text-[#D8D0C5]">
                        Curatorial Note (Optional)
                      </label>
                      <textarea
                        rows={2}
                        maxLength={1000}
                        value={albNote}
                        onChange={(e) => setAlbNote(e.target.value)}
                        placeholder="Notes on documentation approach or permissions..."
                        className="mt-1.5 w-full rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#0B0A09] px-3 py-2 text-sm text-[#F4EFE6]"
                      />
                    </div>

                    {editingAlbum && (
                      <div>
                        <label className="block text-xs text-[#D8D0C5]">
                          Cover Photograph
                        </label>
                        <select
                          value={albCoverPhotoId}
                          onChange={(e) => setAlbCoverPhotoId(e.target.value)}
                          className="mt-1.5 w-full rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#0B0A09] px-3 py-2 text-sm text-[#F4EFE6]"
                        >
                          <option value="">First published photograph (automatic)</option>
                          {allPhotographs
                            .filter((p) => p.albumId === editingAlbum.id)
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.accessionNo} — {p.title}
                              </option>
                            ))}
                        </select>
                      </div>
                    )}

                    <label className="flex cursor-pointer items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        checked={albIsPrivate}
                        onChange={(e) => setAlbIsPrivate(e.target.checked)}
                        className="accent-[#D4A359]"
                      />
                      <span>
                        Private Album (authorized curators only; hidden from public)
                      </span>
                    </label>

                    <button
                      type="submit"
                      disabled={busy}
                      className="cursor-pointer rounded-sm bg-[#D4A359] px-5 py-2 font-mono text-xs font-semibold tracking-[0.12em] text-[#0B0A09] uppercase hover:bg-[#E2B46A] disabled:opacity-50"
                    >
                      {busy
                        ? 'Saving...'
                        : editingAlbum
                        ? 'Update Album'
                        : 'Create Album'}
                    </button>
                  </form>
                )}

                {albums.length === 0 ? (
                  <p className="rounded-sm border border-[rgba(244,239,230,0.08)] bg-[#141210] p-10 text-center text-xs text-[#A89F91]">
                    No albums created yet.
                  </p>
                ) : (
                  <div className="divide-y divide-[rgba(244,239,230,0.08)] rounded-sm border border-[rgba(244,239,230,0.1)] bg-[#141210]">
                    {albums.map((album) => {
                      const count = allPhotographs.filter(
                        (p) => p.albumId === album.id
                      ).length;
                      return (
                        <div
                          key={album.id}
                          className="flex flex-col justify-between gap-3 px-5 py-4 sm:flex-row sm:items-center"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 font-mono text-[11px] text-[#A89F91]">
                              <span className="text-[#D4A359]">{album.eventDate}</span>
                              <span>·</span>
                              <span>{count} total photos</span>
                              <span>·</span>
                              <span
                                className={
                                  album.isPrivate ? 'text-amber-300' : 'text-emerald-300'
                                }
                              >
                                {album.isPrivate ? 'Private' : 'Public'}
                              </span>
                            </div>
                            <p className="mt-1 truncate font-serif text-lg text-[#F4EFE6]">
                              {album.title}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {count > 0 && (
                              <>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => {
                                    setPhotoAlbumFilter(album.id);
                                    setPhotoFilter('all');
                                    setAdminPhotosLimit(50);
                                    setConfirmAlbumDeleteId(null);
                                    setActiveTab('photographs');
                                    setFeedback(null);
                                  }}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-sm border border-[rgba(244,239,230,0.14)] px-3 py-1.5 text-xs text-[#D4A359] hover:border-[#D4A359]"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                  <span>Photos ({count})</span>
                                </button>
                                {confirmAlbumDeleteId === album.id ? (
                                  <>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => void runDeletePhotosInAlbum(album.id)}
                                      className="inline-flex cursor-pointer items-center gap-1 rounded-sm border border-amber-400 bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/30 disabled:opacity-45"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                      <span>Confirm Delete {count}</span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => setConfirmAlbumDeleteId(null)}
                                      className="cursor-pointer rounded-sm border border-[rgba(244,239,230,0.16)] px-2.5 py-1.5 text-xs text-[#A89F91] hover:text-[#F4EFE6]"
                                    >
                                      Cancel
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => setConfirmAlbumDeleteId(album.id)}
                                    className="inline-flex cursor-pointer items-center gap-1 rounded-sm border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-300 hover:border-amber-400 hover:bg-amber-500/20 disabled:opacity-45"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    <span>Delete Photos</span>
                                  </button>
                                )}
                              </>
                            )}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => openEditAlbumForm(album)}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-sm border border-[rgba(244,239,230,0.14)] px-3 py-1.5 text-xs text-[#D8D0C5] hover:border-[#D4A359]"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDeleteAlbum(album)}
                              aria-label={`Delete album ${album.title}`}
                              className="cursor-pointer rounded-sm border border-[rgba(244,239,230,0.14)] p-2 text-[#A89F91] hover:border-amber-400 hover:text-amber-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* CATEGORIES TAB */}
            {activeTab === 'categories' && (
              <div className="space-y-8">
                <form
                  onSubmit={handleSaveCategory}
                  className="rounded-sm border border-[rgba(244,239,230,0.12)] bg-[#141210] p-6"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#D4A359]">
                      <FolderPlus className="h-4 w-4" />
                      <span>
                        {editingCat
                          ? `Editing Category: ${editingCat.name}`
                          : 'Create New Archive Category'}
                      </span>
                    </div>
                    {editingCat && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCat(null);
                          setCatName('');
                          setCatDesc('');
                        }}
                        className="cursor-pointer text-xs text-[#A89F91] hover:text-[#F4EFE6]"
                      >
                        Cancel Edit
                      </button>
                    )}
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="admin-cat-name"
                        className="block text-xs text-[#D8D0C5]"
                      >
                        Category Name
                      </label>
                      <input
                        id="admin-cat-name"
                        type="text"
                        required
                        maxLength={80}
                        value={catName}
                        onChange={(e) => setCatName(e.target.value)}
                        placeholder="e.g., Scouts & Guides"
                        className="mt-1.5 w-full rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#0B0A09] px-3 py-2 text-sm text-[#F4EFE6]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="admin-cat-desc"
                        className="block text-xs text-[#D8D0C5]"
                      >
                        Short Description
                      </label>
                      <input
                        id="admin-cat-desc"
                        type="text"
                        maxLength={300}
                        value={catDesc}
                        onChange={(e) => setCatDesc(e.target.value)}
                        placeholder="Camps, rallies, and outdoor badges"
                        className="mt-1.5 w-full rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#0B0A09] px-3 py-2 text-sm text-[#F4EFE6]"
                      />
                    </div>
                  </div>

                  <div className="mt-4">
                    <button
                      type="submit"
                      disabled={busy}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-sm bg-[#D4A359] px-4 py-2 font-mono text-xs font-semibold tracking-[0.1em] text-[#0B0A09] uppercase hover:bg-[#E2B46A] disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>
                        {editingCat ? 'Save Category Changes' : 'Add Category'}
                      </span>
                    </button>
                  </div>
                </form>

                {categories.length === 0 ? (
                  <p className="rounded-sm border border-[rgba(244,239,230,0.08)] bg-[#141210] p-8 text-center text-xs text-[#A89F91]">
                    No categories created yet. Add your first category above before
                    creating event albums.
                  </p>
                ) : (
                  <div className="divide-y divide-[rgba(244,239,230,0.08)] rounded-sm border border-[rgba(244,239,230,0.1)] bg-[#141210]">
                    {categories.map((cat) => {
                      const count = allPhotographs.filter(
                        (p) => p.categoryId === cat.id
                      ).length;
                      return (
                        <div
                          key={cat.id}
                          className="flex items-center justify-between gap-4 px-5 py-4"
                        >
                          <div className="min-w-0">
                            <p className="font-serif text-lg text-[#F4EFE6]">
                              {cat.name}
                            </p>
                            <p className="truncate text-xs text-[#A89F91]">
                              {cat.description || 'No description'}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="mr-2 font-mono text-xs text-[#A89F91] tabular-nums">
                              {count} plates
                            </span>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                setEditingCat(cat);
                                setCatName(cat.name);
                                setCatDesc(cat.description);
                              }}
                              aria-label={`Edit category ${cat.name}`}
                              className="cursor-pointer rounded-sm border border-[rgba(244,239,230,0.12)] p-2 text-[#A89F91] transition-colors hover:border-[#D4A359] hover:text-[#F4EFE6]"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDeleteCategory(cat)}
                              aria-label={`Delete category ${cat.name}`}
                              className="cursor-pointer rounded-sm border border-[rgba(244,239,230,0.12)] p-2 text-[#A89F91] transition-colors hover:border-amber-400 hover:text-amber-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* COVER PAGE TAB */}
            {activeTab === 'cover' && (
              <div className="space-y-8">
                {/* Live Hero Cover Preview */}
                <div className="overflow-hidden rounded-sm border border-[rgba(244,239,230,0.12)] bg-[#141210]">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[rgba(244,239,230,0.08)] px-5 py-3">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#D4A359]">
                      <Monitor className="h-4 w-4" />
                      <span>Live Cover Page Preview</span>
                    </div>
                    <span className="font-mono text-[11px] text-[#A89F91]">
                      {coverMediaType === 'image'
                        ? 'Full-Bleed Photograph'
                        : coverVideoMode === 'scroll'
                        ? 'Scroll-Scrubbed Video'
                        : 'Autoplay Loop Video'}
                    </span>
                  </div>

                  <div className="relative aspect-[16/9] max-h-[420px] w-full overflow-hidden bg-black">
                    {coverMediaType === 'image' && !coverPendingVideo ? (
                      resolvedCoverMediaUrl || coverMediaUrl ? (
                        <img
                          src={resolvedCoverMediaUrl || coverMediaUrl}
                          alt={coverHeadline}
                          referrerPolicy="no-referrer"
                          className="absolute inset-0 h-full w-full object-cover"
                        />
                      ) : null
                    ) : resolvingCoverPreview && !coverPendingPreviewUrl ? (
                      <div className="absolute inset-0 flex items-center justify-center bg-[#0E0D0B] font-mono text-xs tracking-[0.15em] text-[#A89F91] uppercase">
                        Loading cover video...
                      </div>
                    ) : (
                      <video
                        key={coverPendingPreviewUrl || resolvedCoverMediaUrl || coverMediaUrl}
                        src={coverPendingPreviewUrl || resolvedCoverMediaUrl || coverMediaUrl}
                        autoPlay
                        loop
                        muted
                        playsInline
                        className="absolute inset-0 h-full w-full object-cover"
                      />
                    )}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/85 via-black/55 to-black/25"
                    />
                    <div className="relative z-10 flex h-full items-center px-6 py-8 sm:px-10">
                      <div className="max-w-2xl">
                        <p className="font-mono text-[10px] tracking-[0.2em] text-[#C89F46] uppercase">
                          {coverEyebrow || 'EYEBROW KICKER'}
                        </p>
                        <h3 className="mt-3 font-serif text-2xl leading-tight font-normal text-[#F5F2EB] sm:text-4xl">
                          {coverHeadline || 'Cover Headline'}
                        </h3>
                        <p className="mt-3 line-clamp-3 max-w-lg text-xs leading-relaxed text-[#C9C2B6] sm:text-sm">
                          {coverDesc}
                        </p>
                        <div className="mt-5 flex flex-wrap gap-3">
                          <span className="inline-flex items-center rounded-full bg-[#F5F2EB] px-4 py-2 font-mono text-[10px] font-medium tracking-[0.12em] text-[#0B0B0B] uppercase">
                            {coverPrimaryCta || 'EXPLORE THE GALLERY'}
                          </span>
                          <span className="inline-flex items-center rounded-full border border-white/25 bg-black/35 px-4 py-2 font-mono text-[10px] font-medium tracking-[0.12em] text-[#F5F2EB] uppercase">
                            {coverSecondaryCta || 'BROWSE ALBUMS'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Cover Configuration Form */}
                <form
                  onSubmit={handleSaveCoverPage}
                  className="space-y-6 rounded-sm border border-[rgba(244,239,230,0.12)] bg-[#141210] p-6"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[rgba(244,239,230,0.08)] pb-4">
                    <div>
                      <h3 className="font-serif text-2xl text-[#F4EFE6]">
                        Customize Cover Page
                      </h3>
                      <p className="mt-1 text-xs text-[#A89F91]">
                        Change the homepage cover background (photo or video) and hero
                        typography. Updates go live immediately.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleResetCoverPage()}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-sm border border-[rgba(244,239,230,0.16)] px-3.5 py-2 font-mono text-[11px] text-[#A89F91] uppercase transition-colors hover:border-[#D4A359] hover:text-[#F4EFE6] disabled:opacity-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Reset to Default</span>
                    </button>
                  </div>

                  {/* Background Media Controls */}
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="text-xs font-medium text-[#D8D0C5]">
                        Cover Background Media
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setCoverMediaType('video');
                            if (
                              !coverMediaUrl.startsWith('/videos/') &&
                              !coverMediaUrl.startsWith('/media/videos/') &&
                              inferMediaTypeFromUrl(coverMediaUrl) !== 'video'
                            ) {
                              setCoverMediaUrl(DEFAULT_COVER_SETTINGS.mediaUrl);
                              setCoverVideoMode('scroll');
                            }
                          }}
                          className={`cursor-pointer rounded-sm px-3 py-1.5 font-mono text-[11px] uppercase ${
                            coverMediaType === 'video'
                              ? 'bg-[#D4A359] font-semibold text-[#0B0A09]'
                              : 'border border-[rgba(244,239,230,0.16)] text-[#A89F91]'
                          }`}
                        >
                          Video Cover
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            clearPendingCoverVideo();
                            setCoverMediaType('image');
                            if (
                              coverMediaUrl === DEFAULT_COVER_SETTINGS.mediaUrl ||
                              inferMediaTypeFromUrl(coverMediaUrl) === 'video'
                            ) {
                              const firstImage = publicPhotographs.find(
                                (p) => !isVideoMedia(p)
                              );
                              setCoverMediaUrl(firstImage?.imageUrl ?? '');
                            }
                          }}
                          className={`cursor-pointer rounded-sm px-3 py-1.5 font-mono text-[11px] uppercase ${
                            coverMediaType === 'image'
                              ? 'bg-[#D4A359] font-semibold text-[#0B0A09]'
                              : 'border border-[rgba(244,239,230,0.16)] text-[#A89F91]'
                          }`}
                        >
                          Photo Cover
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                      <div>
                        <label
                          htmlFor="cover-file-upload"
                          className="block text-xs text-[#D8D0C5]"
                        >
                          Upload New Cover Photo or Video (JPEG, PNG, WebP, MP4, WebM, MOV)
                        </label>
                        <input
                          id="cover-file-upload"
                          type="file"
                          accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime,video/x-m4v,.mp4,.webm,.mov,.m4v"
                          onChange={(e) => void handleCoverFileSelect(e)}
                          className="mt-1.5 block w-full cursor-pointer rounded-sm border border-dashed border-[rgba(244,239,230,0.2)] bg-[#0B0A09] px-3 py-2.5 text-xs text-[#A89F91] file:mr-3 file:cursor-pointer file:rounded-sm file:border-0 file:bg-[#D4A359] file:px-3 file:py-1 file:text-xs file:font-semibold file:text-[#0B0A09]"
                        />
                        {coverPendingVideo ? (
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-emerald-300">
                            <span className="flex items-center gap-1.5">
                              <Film className="h-3.5 w-3.5" />
                              <span>
                                Cover video ready ({formatBytesLabel(coverPendingVideo.sizeBytes)}
                                {coverPendingVideo.durationSec > 0
                                  ? ` · ${Math.round(coverPendingVideo.durationSec)}s`
                                  : ''}
                                ) — click Save Cover Page to publish.
                              </span>
                            </span>
                            <button
                              type="button"
                              onClick={clearPendingCoverVideo}
                              className="cursor-pointer font-mono text-[10px] text-[#A89F91] uppercase underline-offset-2 hover:text-amber-300 hover:underline"
                            >
                              Clear
                            </button>
                          </div>
                        ) : (
                          <p className="mt-1.5 text-[11px] text-[#A89F91]">
                            Upload a JPEG/PNG/WebP image or MP4/WebM/MOV/M4V video directly, use{' '}
                            <code className="text-[#D4A359]">/videos/school-frame-by-frame.mp4</code>
                            , or pick a published item.
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="cover-archive-pick"
                          className="block text-xs text-[#D8D0C5]"
                        >
                          Or Choose From Published Archive ({publicPhotographs.length})
                        </label>
                        <select
                          id="cover-archive-pick"
                          defaultValue=""
                          onChange={(e) => {
                            const selected = publicPhotographs.find(
                              (p) => p.id === e.target.value
                            );
                            if (!selected) return;
                            clearPendingCoverVideo();
                            const selectedIsVideo = isVideoMedia(selected);
                            setCoverMediaType(selectedIsVideo ? 'video' : 'image');
                            setCoverMediaUrl(selected.imageUrl);
                            if (selectedIsVideo) {
                              setCoverVideoMode('loop');
                            }
                          }}
                          className="mt-1.5 w-full rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#0B0A09] px-3 py-2.5 text-xs text-[#F4EFE6]"
                        >
                          <option value="">Select a published photo or video...</option>
                          {publicPhotographs.map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.accessionNo} — {item.title} (
                              {isVideoMedia(item) ? 'Video' : 'Photo'})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                      <div
                        className={
                          coverMediaType === 'video' ? 'lg:col-span-8' : 'lg:col-span-12'
                        }
                      >
                        <label
                          htmlFor="cover-media-url"
                          className="block text-xs text-[#D8D0C5]"
                        >
                          Cover Media URL or Uploaded Data URI
                        </label>
                        <input
                          id="cover-media-url"
                          type="text"
                          value={coverMediaUrl}
                          onChange={(e) => {
                            const val = e.target.value;
                            clearPendingCoverVideo();
                            setCoverMediaUrl(val);
                            if (val.trim()) {
                              setCoverMediaType(
                                inferMediaTypeFromUrl(val) === 'video' ? 'video' : 'image'
                              );
                            }
                          }}
                          placeholder="https://... or /videos/school-frame-by-frame.mp4"
                          className="mt-1.5 w-full rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#0B0A09] px-3 py-2 font-mono text-xs text-[#F4EFE6]"
                        />
                      </div>

                      {coverMediaType === 'video' && (
                        <div className="lg:col-span-4">
                          <label
                            htmlFor="cover-video-mode"
                            className="block text-xs text-[#D8D0C5]"
                          >
                            Video Playback Behavior
                          </label>
                          <select
                            id="cover-video-mode"
                            value={coverVideoMode}
                            onChange={(e) =>
                              setCoverVideoMode(
                                e.target.value === 'loop' ? 'loop' : 'scroll'
                              )
                            }
                            className="mt-1.5 w-full rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#0B0A09] px-3 py-2 text-xs text-[#F4EFE6]"
                          >
                            <option value="scroll">Scroll-Scrubbed Film</option>
                            <option value="loop">Autoplay Ambient Loop</option>
                          </select>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Hero Typography & Buttons */}
                  <div className="space-y-4 border-t border-[rgba(244,239,230,0.08)] pt-5">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="cover-eyebrow"
                          className="block text-xs text-[#D8D0C5]"
                        >
                          Eyebrow Kicker
                        </label>
                        <input
                          id="cover-eyebrow"
                          type="text"
                          required
                          maxLength={140}
                          value={coverEyebrow}
                          onChange={(e) => setCoverEyebrow(e.target.value)}
                          className="mt-1.5 w-full rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#0B0A09] px-3 py-2 text-sm text-[#F4EFE6]"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="cover-headline"
                          className="block text-xs text-[#D8D0C5]"
                        >
                          Cover Headline
                        </label>
                        <input
                          id="cover-headline"
                          type="text"
                          required
                          maxLength={160}
                          value={coverHeadline}
                          onChange={(e) => setCoverHeadline(e.target.value)}
                          className="mt-1.5 w-full rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#0B0A09] px-3 py-2 text-sm text-[#F4EFE6]"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="cover-description"
                        className="block text-xs text-[#D8D0C5]"
                      >
                        Cover Description
                      </label>
                      <textarea
                        id="cover-description"
                        rows={3}
                        required
                        maxLength={600}
                        value={coverDesc}
                        onChange={(e) => setCoverDesc(e.target.value)}
                        className="mt-1.5 w-full rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#0B0A09] px-3 py-2 text-sm text-[#F4EFE6]"
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="cover-primary-cta"
                          className="block text-xs text-[#D8D0C5]"
                        >
                          Primary Button Label (Opens Gallery)
                        </label>
                        <input
                          id="cover-primary-cta"
                          type="text"
                          required
                          maxLength={60}
                          value={coverPrimaryCta}
                          onChange={(e) => setCoverPrimaryCta(e.target.value)}
                          className="mt-1.5 w-full rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#0B0A09] px-3 py-2 text-sm text-[#F4EFE6]"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="cover-secondary-cta"
                          className="block text-xs text-[#D8D0C5]"
                        >
                          Secondary Button Label (Opens Albums)
                        </label>
                        <input
                          id="cover-secondary-cta"
                          type="text"
                          required
                          maxLength={60}
                          value={coverSecondaryCta}
                          onChange={(e) => setCoverSecondaryCta(e.target.value)}
                          className="mt-1.5 w-full rounded-sm border border-[rgba(244,239,230,0.14)] bg-[#0B0A09] px-3 py-2 text-sm text-[#F4EFE6]"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <button
                      type="submit"
                      disabled={busy}
                      className="cursor-pointer rounded-sm bg-[#D4A359] px-5 py-2.5 font-mono text-xs font-semibold tracking-[0.1em] text-[#0B0A09] uppercase hover:bg-[#E2B46A] disabled:opacity-50"
                    >
                      {busy ? coverUploadStatus || 'Saving Cover Page...' : 'Save Cover Page'}
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* REQUESTS TAB */}
            {activeTab === 'requests' && (
              <div className="space-y-4">
                {requests.length === 0 ? (
                  <p className="rounded-sm border border-[rgba(244,239,230,0.08)] bg-[#141210] py-12 text-center text-sm text-[#A89F91]">
                    No correction or removal requests have been submitted.
                  </p>
                ) : (
                  requests.map((req) => (
                    <div
                      key={req.id}
                      className="rounded-sm border border-[rgba(244,239,230,0.12)] bg-[#141210] p-5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <p className="font-mono text-xs text-[#D4A359] tabular-nums">
                            {req.referenceCode} · {req.submittedAt} ·{' '}
                            <span
                              className={
                                req.status === 'open'
                                  ? 'text-amber-300'
                                  : 'text-emerald-300'
                              }
                            >
                              {req.status === 'open' ? 'Open Review' : 'Resolved'}
                            </span>
                          </p>
                          <p className="mt-1.5 text-sm font-semibold text-[#F4EFE6]">
                            {req.requesterName} ({req.requesterRole}) ·{' '}
                            <span className="font-normal text-[#A89F91]">
                              {req.contactEmail}
                            </span>
                          </p>
                          {req.accessionNo && (
                            <p className="mt-1 text-xs text-[#D4A359]">
                              Plate {req.accessionNo}: {req.photoTitle}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              const res = await toggleRequestStatus(req.id);
                              showResult(res, `Updated status for ${req.referenceCode}.`);
                              setBusy(false);
                            }}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-sm border border-[rgba(244,239,230,0.16)] px-3 py-1.5 text-xs font-medium text-[#F4EFE6] hover:border-[#D4A359]"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5 text-[#D4A359]" />
                            <span>
                              {req.status === 'open' ? 'Mark Resolved' : 'Reopen'}
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              const res = await deleteRequest(req.id);
                              showResult(res, `Deleted request ${req.referenceCode}.`);
                              setBusy(false);
                            }}
                            aria-label={`Delete request ${req.referenceCode}`}
                            className="cursor-pointer rounded-sm border border-[rgba(244,239,230,0.16)] p-1.5 text-[#A89F91] hover:border-amber-400 hover:text-amber-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <p className="mt-3 text-xs leading-relaxed text-[#D8D0C5]">
                        {req.details}
                      </p>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
