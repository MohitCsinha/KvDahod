import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  DocumentData,
  DocumentSnapshot,
  getDoc,
  getDocFromCache,
  getDocs,
  getDocsFromCache,
  limit,
  orderBy,
  Query,
  query,
  QueryConstraint,
  QueryDocumentSnapshot,
  QuerySnapshot,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  auth,
  AuthUser,
  clearWriteQuotaBackoff,
  commitArchiveOpenIncrement,
  db,
  formatUserFriendlyFirestoreError,
  googleProvider,
  handleFirestoreError,
  isAuthorizedAdminEmail,
  isQuotaExceededError,
  isWriteQuotaBackedOffToday,
  isWriteTimeoutError,
  mapFirebaseUser,
  OperationType,
  testConnection,
  withFirestoreWriteTimeout,
} from '../firebase';
import {
  Album,
  Category,
  CorrectionRequest,
  CoverPageSettings,
  CoverVideoMode,
  DEFAULT_COVER_SETTINGS,
  inferMediaTypeFromUrl,
  MediaType,
  Photograph,
  RequestType,
} from '../types/archive';
import {
  ADMIN_LOCK_ALGORITHM,
  ADMIN_LOCK_DEFAULT_ITERATIONS,
  ADMIN_PASSCODE_MIN_LENGTH,
  constantTimeHexEqual,
  derivePasscodeHashHex,
  generatePasscodeSaltHex,
} from '../utils/adminPasscode';
import {
  clearArchiveSnapshotCache,
  readArchiveSnapshotCache,
  writeArchiveSnapshotCache,
} from '../utils/archiveCache';
import {
  buildChunkedVideoRefUrl,
  deleteMediaChunksFromFirestore,
  InspectedVideoFile,
  invalidateResolvedMediaUrl,
  isChunkedFirestoreVideoUrl,
  uploadVideoChunksToFirestore,
} from '../utils/videoMedia';

const COVER_CACHE_STORAGE_KEY = 'kvd_cover_settings_firebase_v1';
const COVER_SYNC_AT_KEY = 'kvd_cover_sync_at_firebase_v1';
const ARCHIVE_SYNC_META_KEY = 'kvd_archive_sync_meta_firebase_v1';
const ADMIN_UNLOCK_SESSION_PREFIX = 'kvd_admin_unlocked_firebase_';
const COVER_SYNC_TTL_MS = 30 * 60 * 1000;
const OPEN_COUNT_STORAGE_KEY = 'kvd_archive_open_count_v1';
const OPEN_COUNT_SYNC_AT_KEY = 'kvd_archive_open_sync_at_v1';
const OPEN_COUNT_SESSION_KEY = 'kvd_archive_open_counted_session_v1';
const OPEN_COUNT_SYNC_TTL_MS = 10 * 60 * 1000;

export interface NewAlbumInput {
  title: string;
  categoryId: string;
  eventDate: string;
  location: string;
  description: string;
  curatorialNote: string;
  isPrivate: boolean;
}

export interface UpdateAlbumInput {
  title: string;
  categoryId: string;
  eventDate: string;
  location: string;
  description: string;
  curatorialNote: string;
  coverPhotoId: string;
  isPrivate: boolean;
}

export interface NewPhotoInput {
  accessionNo?: string;
  title: string;
  caption: string;
  albumId: string;
  categoryId: string;
  imageUrl: string;
  videoFile?: InspectedVideoFile;
  mediaType?: MediaType;
  aspectRatio: '16:9' | '4:3' | '3:4';
  capturedDate: string;
  photographer: string;
  cameraSpecs: string;
  isApproved: boolean;
  isPublished: boolean;
  downloadPermitted: boolean;
}

export interface UpdatePhotoInput {
  title: string;
  caption: string;
  albumId: string;
  categoryId: string;
  capturedDate: string;
  photographer: string;
  cameraSpecs: string;
  aspectRatio: '16:9' | '4:3' | '3:4';
  isApproved: boolean;
  isPublished: boolean;
  downloadPermitted: boolean;
}

export interface NewRequestInput {
  photoId?: string;
  accessionNo?: string;
  photoTitle?: string;
  requesterName: string;
  requesterRole: string;
  contactEmail: string;
  requestType: RequestType;
  details: string;
}

export interface BulkUploadItemInput extends NewPhotoInput {
  queueId: string;
}

export interface BulkUploadProgress {
  completed: number;
  total: number;
  currentTitle: string;
}

export interface BulkUploadSummary {
  succeededQueueIds: string[];
  failed: { queueId: string; title: string; error: string }[];
}

export interface BulkPhotoUpdateInput {
  isApproved?: boolean;
  isPublished?: boolean;
  downloadPermitted?: boolean;
  albumId?: string;
  categoryId?: string;
}

export interface CoverSettingsInput {
  eyebrow: string;
  headline: string;
  description: string;
  primaryCtaLabel: string;
  secondaryCtaLabel: string;
  mediaType: MediaType;
  mediaUrl: string;
  videoFile?: InspectedVideoFile;
  videoMode: CoverVideoMode;
}

export type AdminPassMode = 'loading' | 'unclaimed' | 'claimed' | 'error';

export type MutationResult<T = void> =
  | ({ ok: true } & (T extends void ? object : { data: T }))
  | { ok: false; error: string };

interface ArchiveContextValue {
  authReady: boolean;
  user: AuthUser | null;
  isAdmin: boolean;
  authError: string | null;
  adminPassMode: AdminPassMode;
  adminLockError: string | null;
  adminPortalUnlocked: boolean;
  refreshAdminPortalStatus: () => Promise<void>;
  setupAdminPassword: (password: string) => Promise<MutationResult>;
  unlockAdminPortal: (password: string) => Promise<MutationResult>;
  changeAdminPassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<MutationResult>;
  lockAdminPortal: () => Promise<void>;
  isLoading: boolean;
  dbError: string | null;
  archiveOpenCount: number;
  categories: Category[];
  albums: Album[];
  allPhotographs: Photograph[];
  publicPhotographs: Photograph[];
  requests: CorrectionRequest[];
  coverSettings: CoverPageSettings;
  coverLoaded: boolean;
  ensureArchiveLoaded: (force?: boolean) => Promise<void>;
  ensureAdminDataLoaded: (force?: boolean) => Promise<void>;
  signInWithGoogle: () => Promise<MutationResult>;
  signOutUser: () => Promise<void>;
  retryConnection: () => void;
  getCategoryById: (id: string) => Category | undefined;
  getAlbumById: (id: string) => Album | undefined;
  getAlbumPublicPhotos: (albumId: string) => Photograph[];
  getAlbumCoverPhoto: (album: Album) => Photograph | undefined;
  createCategory: (name: string, description: string) => Promise<MutationResult>;
  updateCategory: (
    categoryId: string,
    name: string,
    description: string
  ) => Promise<MutationResult>;
  deleteCategory: (categoryId: string) => Promise<MutationResult>;
  createAlbum: (input: NewAlbumInput) => Promise<MutationResult<Album>>;
  updateAlbum: (
    albumId: string,
    input: UpdateAlbumInput
  ) => Promise<MutationResult>;
  deleteAlbum: (albumId: string) => Promise<MutationResult>;
  addPhotograph: (
    input: NewPhotoInput,
    onStatus?: (status: string) => void
  ) => Promise<MutationResult<Photograph>>;
  bulkAddPhotographs: (
    items: BulkUploadItemInput[],
    onProgress?: (progress: BulkUploadProgress) => void,
    shouldAbort?: () => boolean
  ) => Promise<MutationResult<BulkUploadSummary>>;
  updatePhotograph: (
    photoId: string,
    input: UpdatePhotoInput
  ) => Promise<MutationResult>;
  togglePhotoApproval: (photoId: string) => Promise<MutationResult>;
  togglePhotoPublished: (photoId: string) => Promise<MutationResult>;
  togglePhotoDownload: (photoId: string) => Promise<MutationResult>;
  deletePhotograph: (photoId: string) => Promise<MutationResult>;
  bulkUpdatePhotographs: (
    photoIds: string[],
    input: BulkPhotoUpdateInput,
    onProgress?: (done: number, total: number) => void
  ) => Promise<MutationResult<{ updatedCount: number }>>;
  bulkDeletePhotographs: (
    photoIds: string[],
    onProgress?: (done: number, total: number) => void
  ) => Promise<MutationResult<{ deletedCount: number }>>;
  submitRequest: (
    input: NewRequestInput
  ) => Promise<MutationResult<CorrectionRequest>>;
  toggleRequestStatus: (requestId: string) => Promise<MutationResult>;
  deleteRequest: (requestId: string) => Promise<MutationResult>;
  updateCoverSettings: (
    input: CoverSettingsInput,
    onStatus?: (status: string) => void
  ) => Promise<MutationResult>;
  resetCoverSettings: () => Promise<MutationResult>;
}

const ArchiveContext = createContext<ArchiveContextValue | null>(null);

function slugify(value: string): string {
  const cleaned = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  return cleaned || `item-${Date.now().toString(36)}`;
}

function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}-${Date.now().toString(36)}-${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) {
    return val.toMillis();
  }
  if (
    val &&
    typeof val === 'object' &&
    'toMillis' in val &&
    typeof (val as { toMillis?: unknown }).toMillis === 'function'
  ) {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  if (typeof val === 'number' && Number.isFinite(val)) {
    return val;
  }
  return Date.now();
}

function formatDateFromMs(ms: number): string {
  try {
    return new Date(ms).toISOString().slice(0, 10);
  } catch {
    return '';
  }
}

function readCachedCoverSettings(): CoverPageSettings | null {
  try {
    const raw = window.localStorage.getItem(COVER_CACHE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CoverPageSettings>;
    if (!parsed || typeof parsed.headline !== 'string' || typeof parsed.mediaUrl !== 'string') {
      return null;
    }
    return {
      ...DEFAULT_COVER_SETTINGS,
      ...parsed,
      mediaType: parsed.mediaType === 'image' ? 'image' : 'video',
      videoMode: parsed.videoMode === 'loop' ? 'loop' : 'scroll',
    };
  } catch {
    return null;
  }
}

function writeCachedCoverSettings(settings: CoverPageSettings | null): void {
  try {
    if (!settings) {
      window.localStorage.removeItem(COVER_CACHE_STORAGE_KEY);
      window.localStorage.removeItem(COVER_SYNC_AT_KEY);
    } else {
      window.localStorage.setItem(COVER_CACHE_STORAGE_KEY, JSON.stringify(settings));
      window.localStorage.setItem(COVER_SYNC_AT_KEY, String(Date.now()));
    }
  } catch {
    // Ignore storage quota errors
  }
}

function isCoverCacheFresh(): boolean {
  try {
    const raw = window.localStorage.getItem(COVER_SYNC_AT_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    return Number.isFinite(ts) && Date.now() - ts < COVER_SYNC_TTL_MS;
  } catch {
    return false;
  }
}

function clearArchiveSyncMeta(): void {
  try {
    window.localStorage.removeItem(ARCHIVE_SYNC_META_KEY);
  } catch {
    // Ignore storage errors
  }
}

function readCachedOpenCount(): number {
  try {
    const raw = window.localStorage.getItem(OPEN_COUNT_STORAGE_KEY);
    if (!raw) return 0;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : 0;
  } catch {
    return 0;
  }
}

function writeCachedOpenCount(count: number): void {
  try {
    window.localStorage.setItem(OPEN_COUNT_STORAGE_KEY, String(Math.max(0, Math.floor(count))));
    window.localStorage.setItem(OPEN_COUNT_SYNC_AT_KEY, String(Date.now()));
  } catch {
    // Ignore storage errors
  }
}

function isOpenCountCacheFresh(): boolean {
  try {
    const raw = window.localStorage.getItem(OPEN_COUNT_SYNC_AT_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    return Number.isFinite(ts) && Date.now() - ts < OPEN_COUNT_SYNC_TTL_MS;
  } catch {
    return false;
  }
}

function mapCategoryDoc(id: string, data: DocumentData): Category {
  return {
    id,
    name: String(data.name ?? ''),
    slug: String(data.slug ?? ''),
    description: String(data.description ?? ''),
    createdBy: String(data.createdBy ?? ''),
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
  };
}

function mapAlbumDoc(id: string, data: DocumentData): Album {
  return {
    id,
    title: String(data.title ?? ''),
    slug: String(data.slug ?? ''),
    categoryId: String(data.categoryId ?? ''),
    eventDate: String(data.eventDate ?? ''),
    location: String(data.location ?? ''),
    description: String(data.description ?? ''),
    curatorialNote: String(data.curatorialNote ?? ''),
    coverPhotoId: String(data.coverPhotoId ?? ''),
    isPrivate: Boolean(data.isPrivate),
    createdBy: String(data.createdBy ?? ''),
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
  };
}

function mapPhotographDoc(id: string, data: DocumentData): Photograph {
  const aspectRatio: '16:9' | '4:3' | '3:4' =
    data.aspectRatio === '16:9' || data.aspectRatio === '3:4'
      ? data.aspectRatio
      : '4:3';
  const rawUrl = String(data.imageUrl ?? '');
  const mediaType: MediaType =
    data.mediaType === 'video' || data.mediaType === 'image'
      ? data.mediaType
      : inferMediaTypeFromUrl(rawUrl);

  return {
    id,
    accessionNo: String(data.accessionNo ?? ''),
    title: String(data.title ?? ''),
    caption: String(data.caption ?? ''),
    albumId: String(data.albumId ?? ''),
    categoryId: String(data.categoryId ?? ''),
    albumIsPrivate: Boolean(data.albumIsPrivate),
    imageUrl: rawUrl,
    mediaType,
    aspectRatio,
    capturedDate: String(data.capturedDate ?? ''),
    photographer: String(data.photographer ?? ''),
    cameraSpecs: String(data.cameraSpecs ?? ''),
    isApproved: Boolean(data.isApproved),
    isPublished: Boolean(data.isPublished),
    downloadPermitted: Boolean(data.downloadPermitted),
    createdBy: String(data.createdBy ?? ''),
    createdAtMs: toMillis(data.createdAt),
    updatedAtMs: toMillis(data.updatedAt),
  };
}

function mapRequestDoc(id: string, data: DocumentData): CorrectionRequest {
  const createdAtMs = toMillis(data.createdAt);
  return {
    id,
    referenceCode: String(data.referenceCode ?? ''),
    photoId: String(data.photoId ?? ''),
    accessionNo: String(data.accessionNo ?? ''),
    photoTitle: String(data.photoTitle ?? ''),
    requesterName: String(data.requesterName ?? ''),
    requesterRole: String(data.requesterRole ?? ''),
    contactEmail: String(data.contactEmail ?? ''),
    requestType: (data.requestType as RequestType) ?? 'general',
    details: String(data.details ?? ''),
    status: data.status === 'resolved' ? 'resolved' : 'open',
    submittedAt: formatDateFromMs(createdAtMs),
    createdAtMs,
    updatedAtMs: toMillis(data.updatedAt),
  };
}

interface AdminLockRecord {
  salt: string;
  hash: string;
  algorithm: string;
  iterations: number;
}

function getUnlockSessionKey(uid: string): string {
  return `${ADMIN_UNLOCK_SESSION_PREFIX}${uid}`;
}

function readSessionUnlocked(uid: string): boolean {
  try {
    return window.sessionStorage.getItem(getUnlockSessionKey(uid)) === '1';
  } catch {
    return false;
  }
}

function writeSessionUnlocked(uid: string, unlocked: boolean): void {
  try {
    const key = getUnlockSessionKey(uid);
    if (unlocked) {
      window.sessionStorage.setItem(key, '1');
    } else {
      window.sessionStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors
  }
}

export function ArchiveProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [adminPassMode, setAdminPassMode] = useState<AdminPassMode>('loading');
  const [adminLockError, setAdminLockError] = useState<string | null>(null);
  const [adminLockRecord, setAdminLockRecord] = useState<AdminLockRecord | null>(null);
  const [adminPortalUnlocked, setAdminPortalUnlocked] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const [archiveOpenCount, setArchiveOpenCount] = useState<number>(() =>
    readCachedOpenCount()
  );

  const [categories, setCategories] = useState<Category[]>([]);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [photographs, setPhotographs] = useState<Photograph[]>([]);
  const [requests, setRequests] = useState<CorrectionRequest[]>([]);

  const cachedInitialCover = useMemo(() => readCachedCoverSettings(), []);
  const [coverSettings, setCoverSettings] = useState<CoverPageSettings>(
    cachedInitialCover ?? DEFAULT_COVER_SETTINGS
  );
  const [coverLoaded, setCoverLoaded] = useState(true);

  const archiveLoadedRef = useRef<{ loaded: boolean; isAdmin: boolean }>({
    loaded: false,
    isAdmin: false,
  });
  const archiveSyncedAtRef = useRef<number | null>(null);
  const archivePromiseRef = useRef<Promise<void> | null>(null);
  const adminLoadedRef = useRef(false);
  const adminPromiseRef = useRef<Promise<void> | null>(null);

  // Track unique session archive opens cleanly without triggering write-quota retry storms
  useEffect(() => {
    let active = true;

    const trackArchiveOpen = async () => {
      let alreadyCountedSession = false;
      try {
        alreadyCountedSession =
          window.sessionStorage.getItem(OPEN_COUNT_SESSION_KEY) === '1';
      } catch {
        alreadyCountedSession = false;
      }

      const metricRef = doc(db, 'site_metrics', 'archive_opens');

      if (!alreadyCountedSession) {
        try {
          window.sessionStorage.setItem(OPEN_COUNT_SESSION_KEY, '1');
        } catch {
          // Ignore sessionStorage restrictions
        }

        const localSeed = Math.max(1, readCachedOpenCount() + 1);
        if (active) {
          setArchiveOpenCount((prev) => Math.max(prev, localSeed));
          writeCachedOpenCount(localSeed);
        }

        // Read current server count first (reads use a separate quota from writes)
        let serverCount: number | null = null;
        let docExists = false;
        try {
          const snap = await getDoc(metricRef);
          if (snap.exists()) {
            docExists = true;
            const val = Math.floor(Number(snap.data().openCount ?? 0));
            if (Number.isFinite(val) && val >= 0) {
              serverCount = val;
            }
          }
        } catch {
          // Keep optimistic/cached count silently on read quota or offline failures
        }

        if (active && serverCount !== null) {
          const displayCount = isWriteQuotaBackedOffToday()
            ? Math.max(serverCount, localSeed)
            : serverCount + 1;
          setArchiveOpenCount(displayCount);
          writeCachedOpenCount(displayCount);
        }

        // Skip write if daily write quota was already exhausted today (resets midnight Pacific)
        if (isWriteQuotaBackedOffToday()) {
          return;
        }

        const commitRes = await commitArchiveOpenIncrement(docExists);
        if (active && commitRes.ok && typeof commitRes.openCount === 'number') {
          setArchiveOpenCount(commitRes.openCount);
          writeCachedOpenCount(commitRes.openCount);
        }
        return;
      }

      if (!isOpenCountCacheFresh()) {
        try {
          let snap;
          try {
            snap = await getDoc(metricRef);
          } catch {
            snap = await getDocFromCache(metricRef);
          }
          if (active && snap.exists()) {
            const count = Math.max(1, Math.floor(Number(snap.data().openCount ?? 1)));
            setArchiveOpenCount(count);
            writeCachedOpenCount(count);
          }
        } catch {
          // Keep cached count silently
        }
      }
    };

    void trackArchiveOpen();
    return () => {
      active = false;
    };
  }, []);

  const refreshAdminPortalStatus = useCallback(async () => {
    if (!authReady || !isAdmin || !user) {
      setAdminLockRecord(null);
      setAdminPortalUnlocked(false);
      setAdminLockError(null);
      setAdminPassMode('loading');
      return;
    }

    setAdminLockError(null);
    setAdminPassMode('loading');

    const path = 'site_settings/admin_lock';
    try {
      let snap;
      try {
        snap = await getDoc(doc(db, 'site_settings', 'admin_lock'));
      } catch (error) {
        try {
          snap = await getDocFromCache(doc(db, 'site_settings', 'admin_lock'));
        } catch {
          handleFirestoreError(error, OperationType.GET, path);
        }
      }

      if (!snap.exists()) {
        setAdminLockRecord(null);
        setAdminPortalUnlocked(false);
        writeSessionUnlocked(user.uid, false);
        setAdminPassMode('unclaimed');
        return;
      }

      const payload = snap.data();
      const record: AdminLockRecord = {
        salt: String(payload.salt ?? ''),
        hash: String(payload.hash ?? ''),
        algorithm: String(payload.algorithm ?? ADMIN_LOCK_ALGORITHM),
        iterations:
          typeof payload.iterations === 'number'
            ? payload.iterations
            : ADMIN_LOCK_DEFAULT_ITERATIONS,
      };
      if (!record.salt || !record.hash) {
        setAdminLockRecord(null);
        setAdminPortalUnlocked(false);
        setAdminPassMode('unclaimed');
        return;
      }
      setAdminLockRecord(record);
      setAdminPassMode('claimed');
      setAdminPortalUnlocked(readSessionUnlocked(user.uid));
    } catch (error) {
      setAdminLockRecord(null);
      setAdminPortalUnlocked(false);
      setAdminLockError(formatUserFriendlyFirestoreError(error));
      setAdminPassMode('error');
    }
  }, [authReady, isAdmin, user]);

  useEffect(() => {
    if (!authReady) return;
    if (isAdmin && user) {
      if (readSessionUnlocked(user.uid)) {
        setAdminPortalUnlocked(true);
        setAdminPassMode('claimed');
        setAdminLockError(null);
      }
    } else {
      setAdminLockRecord(null);
      setAdminPortalUnlocked(false);
      setAdminLockError(null);
      setAdminPassMode('loading');
    }
  }, [authReady, isAdmin, user]);

  const setupAdminPassword = useCallback(
    async (password: string): Promise<MutationResult> => {
      if (!user || !isAdmin) {
        return { ok: false, error: 'Sign in with an authorized curator Google account first.' };
      }
      const trimmed = password.trim();
      if (trimmed.length < ADMIN_PASSCODE_MIN_LENGTH || trimmed.length > 128) {
        return {
          ok: false,
          error: `Passcode must be between ${ADMIN_PASSCODE_MIN_LENGTH} and 128 characters.`,
        };
      }

      const path = 'site_settings/admin_lock';
      try {
        let existingSnap;
        try {
          existingSnap = await getDoc(doc(db, 'site_settings', 'admin_lock'));
        } catch (error) {
          handleFirestoreError(error, OperationType.GET, path);
        }

        if (existingSnap.exists()) {
          await refreshAdminPortalStatus();
          return {
            ok: false,
            error: 'An admin passcode is already set in Firestore. Enter it to unlock.',
          };
        }

        const salt = generatePasscodeSaltHex(16);
        const hash = await derivePasscodeHashHex(
          trimmed,
          salt,
          ADMIN_LOCK_DEFAULT_ITERATIONS
        );
        const lockData = {
          salt,
          hash,
          algorithm: ADMIN_LOCK_ALGORITHM,
          iterations: ADMIN_LOCK_DEFAULT_ITERATIONS,
        };

        try {
          await setDoc(doc(db, 'site_settings', 'admin_lock'), {
            ...lockData,
            updatedBy: user.uid,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, path);
        }

        setAdminLockRecord(lockData);
        setAdminPassMode('claimed');
        setAdminLockError(null);
        setAdminPortalUnlocked(true);
        writeSessionUnlocked(user.uid, true);
        return { ok: true };
      } catch (error) {
        return { ok: false, error: formatUserFriendlyFirestoreError(error) };
      }
    },
    [isAdmin, refreshAdminPortalStatus, user]
  );

  const unlockAdminPortal = useCallback(
    async (password: string): Promise<MutationResult> => {
      if (!user || !isAdmin) {
        return { ok: false, error: 'Sign in with an authorized curator Google account first.' };
      }
      const trimmed = password.trim();
      if (!trimmed || trimmed.length > 128) {
        return { ok: false, error: 'Enter the administrator portal passcode.' };
      }

      const path = 'site_settings/admin_lock';
      try {
        let record = adminLockRecord;
        if (!record) {
          let snap;
          try {
            snap = await getDoc(doc(db, 'site_settings', 'admin_lock'));
          } catch (error) {
            try {
              snap = await getDocFromCache(doc(db, 'site_settings', 'admin_lock'));
            } catch {
              handleFirestoreError(error, OperationType.GET, path);
            }
          }

          if (!snap.exists()) {
            setAdminPassMode('unclaimed');
            return {
              ok: false,
              error: 'No passcode has been set yet. Create your portal passcode first.',
            };
          }
          const payload = snap.data();
          record = {
            salt: String(payload.salt ?? ''),
            hash: String(payload.hash ?? ''),
            algorithm: String(payload.algorithm ?? ADMIN_LOCK_ALGORITHM),
            iterations:
              typeof payload.iterations === 'number'
                ? payload.iterations
                : ADMIN_LOCK_DEFAULT_ITERATIONS,
          };
          setAdminLockRecord(record);
        }

        const candidateHash = await derivePasscodeHashHex(
          trimmed,
          record.salt,
          record.iterations
        );
        if (!constantTimeHexEqual(candidateHash, record.hash)) {
          return { ok: false, error: 'Incorrect admin portal passcode.' };
        }

        setAdminPassMode('claimed');
        setAdminLockError(null);
        setAdminPortalUnlocked(true);
        writeSessionUnlocked(user.uid, true);
        return { ok: true };
      } catch (error) {
        return { ok: false, error: formatUserFriendlyFirestoreError(error) };
      }
    },
    [adminLockRecord, isAdmin, user]
  );

  const changeAdminPassword = useCallback(
    async (currentPassword: string, newPassword: string): Promise<MutationResult> => {
      if (!user || !isAdmin || !adminPortalUnlocked) {
        return { ok: false, error: 'Unlocked admin portal and curator sign-in required.' };
      }
      const curr = currentPassword.trim();
      const next = newPassword.trim();
      if (!curr) {
        return { ok: false, error: 'Enter your current portal passcode.' };
      }
      if (next.length < ADMIN_PASSCODE_MIN_LENGTH || next.length > 128) {
        return {
          ok: false,
          error: `New passcode must be between ${ADMIN_PASSCODE_MIN_LENGTH} and 128 characters.`,
        };
      }

      const path = 'site_settings/admin_lock';
      try {
        let snap;
        try {
          snap = await getDoc(doc(db, 'site_settings', 'admin_lock'));
        } catch (error) {
          handleFirestoreError(error, OperationType.GET, path);
        }

        if (!snap.exists()) {
          return { ok: false, error: 'Portal passcode record was not found.' };
        }
        const payload = snap.data();
        const existingRecord: AdminLockRecord = {
          salt: String(payload.salt ?? ''),
          hash: String(payload.hash ?? ''),
          algorithm: String(payload.algorithm ?? ADMIN_LOCK_ALGORITHM),
          iterations:
            typeof payload.iterations === 'number'
              ? payload.iterations
              : ADMIN_LOCK_DEFAULT_ITERATIONS,
        };
        const verifiedHash = await derivePasscodeHashHex(
          curr,
          existingRecord.salt,
          existingRecord.iterations
        );
        if (!constantTimeHexEqual(verifiedHash, existingRecord.hash)) {
          return { ok: false, error: 'Current passcode is incorrect.' };
        }

        const newSalt = generatePasscodeSaltHex(16);
        const newHash = await derivePasscodeHashHex(
          next,
          newSalt,
          ADMIN_LOCK_DEFAULT_ITERATIONS
        );
        const nextData = {
          salt: newSalt,
          hash: newHash,
          algorithm: ADMIN_LOCK_ALGORITHM,
          iterations: ADMIN_LOCK_DEFAULT_ITERATIONS,
        };

        try {
          await updateDoc(doc(db, 'site_settings', 'admin_lock'), {
            ...nextData,
            updatedBy: user.uid,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, path);
        }

        setAdminLockRecord(nextData);
        return { ok: true };
      } catch (error) {
        return { ok: false, error: formatUserFriendlyFirestoreError(error) };
      }
    },
    [adminPortalUnlocked, isAdmin, user]
  );

  const lockAdminPortal = useCallback(async () => {
    if (user?.uid) {
      writeSessionUnlocked(user.uid, false);
    }
    setAdminPortalUnlocked(false);
    setAdminPassMode('loading');
    adminLoadedRef.current = false;
    setRequests([]);
    void clearArchiveSnapshotCache('admin');
  }, [user]);

  useEffect(() => {
    let active = true;

    const resolveSessionUser = async (mapped: AuthUser | null) => {
      if (!active) return;
      setAuthError(null);
      setUser(mapped);

      if (!mapped || !mapped.emailVerified) {
        setIsAdmin(false);
        setAdminPortalUnlocked(false);
        setAdminLockRecord(null);
        setAuthReady(true);
        return;
      }

      if (isAuthorizedAdminEmail(mapped.email)) {
        setIsAdmin(true);
        setAuthReady(true);
        return;
      }

      const adminDocPath = `admins/${mapped.uid}`;
      const isOnAdminRoute =
        typeof window !== 'undefined' &&
        (window.location.pathname.toLowerCase().startsWith('/admin') ||
          window.location.hash.toLowerCase().startsWith('#/admin'));
      try {
        let adminSnap;
        try {
          adminSnap = await getDoc(doc(db, 'admins', mapped.uid));
        } catch (error) {
          try {
            adminSnap = await getDocFromCache(doc(db, 'admins', mapped.uid));
          } catch {
            handleFirestoreError(error, OperationType.GET, adminDocPath);
          }
        }
        if (!active) return;
        const hasAdmin = adminSnap.exists();
        setIsAdmin(hasAdmin);
        if (!hasAdmin) {
          setAdminPortalUnlocked(false);
          setAdminLockRecord(null);
          if (!isOnAdminRoute) {
            // Clear any leftover non-admin viewer session since public viewers have no login
            void signOut(auth).catch(() => {});
          }
        }
      } catch {
        if (!active) return;
        setIsAdmin(false);
        setAdminPortalUnlocked(false);
        setAdminLockRecord(null);
      } finally {
        if (active) {
          setAuthReady(true);
        }
      }
    };

    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      void resolveSessionUser(mapFirebaseUser(fbUser));
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const loadCoverSettings = useCallback(
    async (force = false) => {
      if (!force && cachedInitialCover && isCoverCacheFresh()) {
        setCoverLoaded(true);
        return;
      }
      const path = 'site_settings/cover';
      try {
        let snap;
        try {
          snap = await getDoc(doc(db, 'site_settings', 'cover'));
        } catch (error) {
          try {
            snap = await getDocFromCache(doc(db, 'site_settings', 'cover'));
          } catch {
            handleFirestoreError(error, OperationType.GET, path);
          }
        }

        if (snap.exists()) {
          const data = snap.data();
          const rawUrl = String(data.mediaUrl ?? '').trim();
          const mediaType: MediaType =
            data.mediaType === 'image' || data.mediaType === 'video'
              ? data.mediaType
              : inferMediaTypeFromUrl(rawUrl);
          const videoMode: CoverVideoMode =
            data.videoMode === 'loop' ? 'loop' : 'scroll';
          const next: CoverPageSettings = {
            eyebrow: String(data.eyebrow ?? DEFAULT_COVER_SETTINGS.eyebrow),
            headline: String(data.headline ?? DEFAULT_COVER_SETTINGS.headline),
            description: String(data.description ?? DEFAULT_COVER_SETTINGS.description),
            primaryCtaLabel: String(
              data.primaryCtaLabel ?? DEFAULT_COVER_SETTINGS.primaryCtaLabel
            ),
            secondaryCtaLabel: String(
              data.secondaryCtaLabel ?? DEFAULT_COVER_SETTINGS.secondaryCtaLabel
            ),
            mediaType,
            mediaUrl: rawUrl || DEFAULT_COVER_SETTINGS.mediaUrl,
            videoMode,
            updatedBy: String(data.updatedBy ?? ''),
            updatedAtMs: toMillis(data.updatedAt),
          };
          setCoverSettings(next);
          writeCachedCoverSettings(next);
        }
      } catch {
        // Keep cached or default cover settings silently
      } finally {
        setCoverLoaded(true);
      }
    },
    [cachedInitialCover]
  );

  useEffect(() => {
    void loadCoverSettings(false);
  }, [loadCoverSettings]);

  const fetchAllCollectionDocs = useCallback(
    async (
      collectionPath: string,
      constraints: QueryConstraint[]
    ): Promise<QueryDocumentSnapshot<DocumentData>[]> => {
      const PAGE_SIZE = 250;
      const allDocs: QueryDocumentSnapshot<DocumentData>[] = [];
      let cursor: DocumentSnapshot<DocumentData> | null = null;

      while (true) {
        let snap: QuerySnapshot<DocumentData>;
        const q: Query<DocumentData> = cursor
          ? query(
              collection(db, collectionPath),
              ...constraints,
              startAfter(cursor),
              limit(PAGE_SIZE)
            )
          : query(collection(db, collectionPath), ...constraints, limit(PAGE_SIZE));
        try {
          snap = await getDocs(q);
        } catch (error) {
          try {
            const cachedPage = await getDocsFromCache(q);
            if (!cachedPage.empty) {
              snap = cachedPage;
            } else if (cursor === null) {
              const cachedAll = await getDocsFromCache(
                query(collection(db, collectionPath), ...constraints)
              );
              if (!cachedAll.empty) {
                return cachedAll.docs;
              }
              handleFirestoreError(error, OperationType.LIST, collectionPath);
            } else {
              handleFirestoreError(error, OperationType.LIST, collectionPath);
            }
          } catch {
            handleFirestoreError(error, OperationType.LIST, collectionPath);
          }
        }

        allDocs.push(...snap.docs);
        if (snap.docs.length < PAGE_SIZE) {
          break;
        }
        cursor = snap.docs[snap.docs.length - 1];
      }

      return allDocs;
    },
    []
  );

  const ensureArchiveLoaded = useCallback(
    async (force = false) => {
      if (!authReady) return;
      if (
        !force &&
        archiveLoadedRef.current.loaded &&
        archiveLoadedRef.current.isAdmin === isAdmin
      ) {
        return;
      }
      if (!force && archivePromiseRef.current) {
        return archivePromiseRef.current;
      }

      const cacheKey = isAdmin ? 'admin' : 'public';
      if (force) {
        clearArchiveSyncMeta();
        archiveSyncedAtRef.current = null;
      }

      const run = async () => {
        setDbError(null);
        let hydratedStale = false;

        if (!force) {
          const freshCached = await readArchiveSnapshotCache(cacheKey, false);
          if (freshCached) {
            setCategories(freshCached.categories);
            setAlbums(freshCached.albums);
            setPhotographs(freshCached.photographs);
            archiveSyncedAtRef.current = freshCached.cachedAt;
            archiveLoadedRef.current = { loaded: true, isAdmin };
            setIsLoading(false);
            archivePromiseRef.current = null;
            return;
          }

          // Hydrate any stale snapshot immediately so uploaded photos remain visible
          // even before network fetch completes or if Firestore daily quota is exhausted.
          const stalePrimary = await readArchiveSnapshotCache(cacheKey, true);
          const staleFallback =
            stalePrimary ??
            (cacheKey === 'admin' ? await readArchiveSnapshotCache('public', true) : null);
          if (
            staleFallback &&
            (staleFallback.photographs.length > 0 ||
              staleFallback.albums.length > 0 ||
              staleFallback.categories.length > 0)
          ) {
            hydratedStale = true;
            setCategories((prev) =>
              prev.length > 0 ? prev : staleFallback.categories
            );
            setAlbums((prev) => (prev.length > 0 ? prev : staleFallback.albums));
            setPhotographs((prev) =>
              prev.length > 0 ? prev : staleFallback.photographs
            );
          }
        }

        if (!hydratedStale) {
          setIsLoading(true);
        }

        try {
          const catDocs = await fetchAllCollectionDocs('categories', [
            orderBy('name', 'asc'),
          ]);
          const loadedCategories = catDocs.map((d) => mapCategoryDoc(d.id, d.data()));
          setCategories(loadedCategories);

          const albumDocs = await fetchAllCollectionDocs(
            'albums',
            isAdmin ? [orderBy('createdAt', 'desc')] : [where('isPrivate', '==', false)]
          );
          const loadedAlbums = albumDocs
            .map((d) => mapAlbumDoc(d.id, d.data()))
            .sort((a, b) => b.createdAtMs - a.createdAtMs);
          setAlbums(loadedAlbums);

          const photoDocs = await fetchAllCollectionDocs(
            'photographs',
            isAdmin
              ? [orderBy('createdAt', 'desc')]
              : [
                  where('isApproved', '==', true),
                  where('isPublished', '==', true),
                  where('albumIsPrivate', '==', false),
                ]
          );
          const loadedPhotos = photoDocs
            .map((d) => mapPhotographDoc(d.id, d.data()))
            .sort((a, b) => b.createdAtMs - a.createdAtMs);
          setPhotographs(loadedPhotos);

          const syncedAt = Date.now();
          archiveSyncedAtRef.current = syncedAt;
          archiveLoadedRef.current = { loaded: true, isAdmin };
          void writeArchiveSnapshotCache(cacheKey, {
            categories: loadedCategories,
            albums: loadedAlbums,
            photographs: loadedPhotos,
            cachedAt: syncedAt,
          });
          if (isAdmin) {
            const pubAlbums = loadedAlbums.filter((a) => !a.isPrivate);
            const pubAlbumIds = new Set(pubAlbums.map((a) => a.id));
            void writeArchiveSnapshotCache('public', {
              categories: loadedCategories,
              albums: pubAlbums,
              photographs: loadedPhotos.filter(
                (p) =>
                  p.isApproved &&
                  p.isPublished &&
                  !p.albumIsPrivate &&
                  pubAlbumIds.has(p.albumId)
              ),
              cachedAt: syncedAt,
            });
          }
        } catch (err) {
          const staleCached =
            (await readArchiveSnapshotCache(cacheKey, true)) ??
            (cacheKey === 'admin'
              ? await readArchiveSnapshotCache('public', true)
              : null);
          if (staleCached) {
            setCategories((prev) =>
              prev.length > 0 ? prev : staleCached.categories
            );
            setAlbums((prev) => (prev.length > 0 ? prev : staleCached.albums));
            setPhotographs((prev) =>
              prev.length > 0 ? prev : staleCached.photographs
            );
          }
          setDbError(
            formatUserFriendlyFirestoreError(err, isAdmin ? 'admin' : 'public')
          );
        } finally {
          setIsLoading(false);
          archivePromiseRef.current = null;
        }
      };

      const promise = run();
      archivePromiseRef.current = promise;
      return promise;
    },
    [authReady, isAdmin, fetchAllCollectionDocs]
  );

  useEffect(() => {
    if (!archiveLoadedRef.current.loaded || isLoading) return;
    if (archiveLoadedRef.current.isAdmin !== isAdmin) return;
    const cacheKey = isAdmin ? 'admin' : 'public';
    const cachedAt = archiveSyncedAtRef.current ?? Date.now();
    void writeArchiveSnapshotCache(cacheKey, {
      categories,
      albums,
      photographs,
      cachedAt,
    });
    if (isAdmin) {
      const pubAlbums = albums.filter((a) => !a.isPrivate);
      const pubAlbumIds = new Set(pubAlbums.map((a) => a.id));
      void writeArchiveSnapshotCache('public', {
        categories,
        albums: pubAlbums,
        photographs: photographs.filter(
          (p) =>
            p.isApproved &&
            p.isPublished &&
            !p.albumIsPrivate &&
            pubAlbumIds.has(p.albumId)
        ),
        cachedAt,
      });
    }
  }, [categories, albums, photographs, isAdmin, isLoading]);

  const ensureAdminDataLoaded = useCallback(
    async (force = false) => {
      if (!authReady || !isAdmin || !adminPortalUnlocked) return;
      if (!force && adminLoadedRef.current) return;
      if (!force && adminPromiseRef.current) return adminPromiseRef.current;

      const run = async () => {
        try {
          const reqDocs = await fetchAllCollectionDocs('requests', [
            orderBy('createdAt', 'desc'),
          ]);
          setRequests(reqDocs.map((d) => mapRequestDoc(d.id, d.data())));
          adminLoadedRef.current = true;
        } catch (err) {
          setDbError(formatUserFriendlyFirestoreError(err));
        } finally {
          adminPromiseRef.current = null;
        }
      };

      const promise = run();
      adminPromiseRef.current = promise;
      return promise;
    },
    [authReady, isAdmin, adminPortalUnlocked, fetchAllCollectionDocs]
  );

  useEffect(() => {
    if (!authReady) return;
    if (archiveLoadedRef.current.loaded && archiveLoadedRef.current.isAdmin !== isAdmin) {
      archiveLoadedRef.current = { loaded: false, isAdmin: false };
      void ensureArchiveLoaded(false);
    }
  }, [authReady, isAdmin, ensureArchiveLoaded]);

  const retryConnection = useCallback(() => {
    clearWriteQuotaBackoff();
    archiveLoadedRef.current = { loaded: false, isAdmin: false };
    adminLoadedRef.current = false;
    setDbError(null);
    void testConnection().then((res) => {
      if (!res.ok && res.error) {
        setDbError(res.error);
      }
    });
    void loadCoverSettings(true);
    void ensureArchiveLoaded(true);
    if (isAdmin && adminPortalUnlocked) {
      void ensureAdminDataLoaded(true);
    }
  }, [
    loadCoverSettings,
    ensureArchiveLoaded,
    ensureAdminDataLoaded,
    isAdmin,
    adminPortalUnlocked,
  ]);

  const signInWithGoogle = useCallback(async (): Promise<MutationResult> => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      return { ok: true };
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : 'Unable to sign in with Google.';
      setAuthError(msg);
      return { ok: false, error: msg };
    }
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    if (user?.uid) {
      writeSessionUnlocked(user.uid, false);
    }
    setAdminPortalUnlocked(false);
    setAdminPassMode('loading');
    setAdminLockRecord(null);
    adminLoadedRef.current = false;
    setRequests([]);
    void clearArchiveSnapshotCache('admin');
    await signOut(auth);
  }, [user]);

  const visibleAlbums = useMemo(
    () => (isAdmin ? albums : albums.filter((a) => !a.isPrivate)),
    [albums, isAdmin]
  );

  const publicPhotographs = useMemo(() => {
    const allowedAlbumIds = new Set(visibleAlbums.map((a) => a.id));
    return photographs.filter(
      (p) =>
        p.isApproved &&
        p.isPublished &&
        (isAdmin || (!p.albumIsPrivate && allowedAlbumIds.has(p.albumId)))
    );
  }, [photographs, visibleAlbums, isAdmin]);

  const getCategoryById = useCallback(
    (id: string) => categories.find((cat) => cat.id === id),
    [categories]
  );

  const getAlbumById = useCallback(
    (id: string) => visibleAlbums.find((album) => album.id === id),
    [visibleAlbums]
  );

  const getAlbumPublicPhotos = useCallback(
    (albumId: string) => publicPhotographs.filter((p) => p.albumId === albumId),
    [publicPhotographs]
  );

  const getAlbumCoverPhoto = useCallback(
    (album: Album) => {
      const albumPhotos = getAlbumPublicPhotos(album.id);
      const exactCover = albumPhotos.find((p) => p.id === album.coverPhotoId);
      return exactCover ?? albumPhotos[0];
    },
    [getAlbumPublicPhotos]
  );

  const createCategory = async (
    name: string,
    description: string
  ): Promise<MutationResult> => {
    if (!user || !isAdmin || !adminPortalUnlocked) {
      return { ok: false, error: 'Unlocked admin portal and curator sign-in required.' };
    }
    const trimmed = name.trim().slice(0, 80);
    if (!trimmed) {
      return { ok: false, error: 'Category name is required.' };
    }
    const slug = slugify(trimmed).slice(0, 100);
    const exists = categories.some(
      (cat) => cat.slug === slug || cat.name.toLowerCase() === trimmed.toLowerCase()
    );
    if (exists) {
      return { ok: false, error: 'A category with this name already exists.' };
    }

    const id = generateId(`cat-${slug.slice(0, 24)}`);
    const cleanDesc = description.trim().slice(0, 300);
    const path = `categories/${id}`;
    try {
      try {
        await setDoc(doc(db, 'categories', id), {
          name: trimmed,
          slug,
          description: cleanDesc,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }

      const now = Date.now();
      const created: Category = {
        id,
        name: trimmed,
        slug,
        description: cleanDesc,
        createdBy: user.uid,
        createdAtMs: now,
        updatedAtMs: now,
      };
      setCategories((prev) =>
        [...prev, created].sort((a, b) => a.name.localeCompare(b.name))
      );
      return { ok: true };
    } catch (error) {
      return { ok: false, error: formatUserFriendlyFirestoreError(error) };
    }
  };

  const updateCategory = async (
    categoryId: string,
    name: string,
    description: string
  ): Promise<MutationResult> => {
    if (!user || !isAdmin || !adminPortalUnlocked) {
      return { ok: false, error: 'Unlocked admin portal and curator sign-in required.' };
    }
    const trimmed = name.trim().slice(0, 80);
    if (!trimmed) {
      return { ok: false, error: 'Category name is required.' };
    }
    const slug = slugify(trimmed).slice(0, 100);
    const cleanDesc = description.trim().slice(0, 300);
    const syncedTitle = trimmed.slice(0, 160);

    const existingCat = categories.find((c) => c.id === categoryId);
    const categoryChanged =
      !existingCat ||
      existingCat.name !== trimmed ||
      existingCat.slug !== slug ||
      existingCat.description !== cleanDesc;
    const affectedPhotos = photographs.filter(
      (p) => p.categoryId === categoryId && p.title !== syncedTitle
    );

    if (!categoryChanged && affectedPhotos.length === 0) {
      return { ok: true };
    }

    try {
      try {
        if (categoryChanged) {
          const catBatch = writeBatch(db);
          catBatch.update(doc(db, 'categories', categoryId), {
            name: trimmed,
            slug,
            description: cleanDesc,
            updatedAt: serverTimestamp(),
          });
          await catBatch.commit();
        }

        const BATCH_SIZE = 200;
        for (let i = 0; i < affectedPhotos.length; i += BATCH_SIZE) {
          const photoBatch = writeBatch(db);
          const slice = affectedPhotos.slice(i, i + BATCH_SIZE);
          for (const photo of slice) {
            photoBatch.update(doc(db, 'photographs', photo.id), {
              title: syncedTitle,
              updatedAt: serverTimestamp(),
            });
          }
          await photoBatch.commit();
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `categories/${categoryId}`);
      }

      const now = Date.now();
      setCategories((prev) =>
        prev
          .map((c) =>
            c.id === categoryId
              ? { ...c, name: trimmed, slug, description: cleanDesc, updatedAtMs: now }
              : c
          )
          .sort((a, b) => a.name.localeCompare(b.name))
      );
      setPhotographs((prev) =>
        prev.map((p) =>
          p.categoryId === categoryId ? { ...p, title: syncedTitle, updatedAtMs: now } : p
        )
      );
      return { ok: true };
    } catch (error) {
      return { ok: false, error: formatUserFriendlyFirestoreError(error) };
    }
  };

  const deleteCategory = async (categoryId: string): Promise<MutationResult> => {
    if (!user || !isAdmin || !adminPortalUnlocked) {
      return { ok: false, error: 'Unlocked admin portal and curator sign-in required.' };
    }
    const inUsePhotos = photographs.some((p) => p.categoryId === categoryId);
    const inUseAlbums = albums.some((a) => a.categoryId === categoryId);
    if (inUsePhotos || inUseAlbums) {
      return {
        ok: false,
        error: 'Reassign or remove linked albums and photographs before deleting this category.',
      };
    }

    const path = `categories/${categoryId}`;
    try {
      try {
        await deleteDoc(doc(db, 'categories', categoryId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
      setCategories((prev) => prev.filter((c) => c.id !== categoryId));
      return { ok: true };
    } catch (error) {
      return { ok: false, error: formatUserFriendlyFirestoreError(error) };
    }
  };

  const createAlbum = async (input: NewAlbumInput): Promise<MutationResult<Album>> => {
    if (!user || !isAdmin || !adminPortalUnlocked) {
      return { ok: false, error: 'Unlocked admin portal and curator sign-in required.' };
    }
    const title = input.title.trim().slice(0, 140);
    if (
      !title ||
      !input.categoryId ||
      !input.eventDate.trim() ||
      !input.location.trim() ||
      !input.description.trim()
    ) {
      return {
        ok: false,
        error: 'Please complete album title, category, event date, location, and description.',
      };
    }

    const slug = slugify(title).slice(0, 160);
    const id = generateId(`alb-${slug.slice(0, 24)}`);
    const payload = {
      title,
      slug,
      categoryId: input.categoryId,
      eventDate: input.eventDate.trim().slice(0, 40),
      location: input.location.trim().slice(0, 140),
      description: input.description.trim().slice(0, 1000),
      curatorialNote: input.curatorialNote.trim().slice(0, 1000),
      coverPhotoId: '',
      isPrivate: Boolean(input.isPrivate),
      createdBy: user.uid,
    };

    try {
      try {
        await setDoc(doc(db, 'albums', id), {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `albums/${id}`);
      }

      const now = Date.now();
      const created: Album = {
        id,
        ...payload,
        createdAtMs: now,
        updatedAtMs: now,
      };
      setAlbums((prev) => [created, ...prev]);
      return { ok: true, data: created };
    } catch (error) {
      return { ok: false, error: formatUserFriendlyFirestoreError(error) };
    }
  };

  const updateAlbum = async (
    albumId: string,
    input: UpdateAlbumInput
  ): Promise<MutationResult> => {
    if (!user || !isAdmin || !adminPortalUnlocked) {
      return { ok: false, error: 'Unlocked admin portal and curator sign-in required.' };
    }
    const existing = albums.find((a) => a.id === albumId);
    if (!existing) {
      return { ok: false, error: 'Album not found.' };
    }
    const title = input.title.trim().slice(0, 140);
    if (
      !title ||
      !input.categoryId ||
      !input.eventDate.trim() ||
      !input.location.trim() ||
      !input.description.trim()
    ) {
      return { ok: false, error: 'Album fields cannot be empty.' };
    }

    const privacyChanged = existing.isPrivate !== Boolean(input.isPrivate);
    const updatedFields = {
      title,
      slug: slugify(title).slice(0, 160),
      categoryId: input.categoryId,
      eventDate: input.eventDate.trim().slice(0, 40),
      location: input.location.trim().slice(0, 140),
      description: input.description.trim().slice(0, 1000),
      curatorialNote: input.curatorialNote.trim().slice(0, 1000),
      coverPhotoId: input.coverPhotoId.trim(),
      isPrivate: Boolean(input.isPrivate),
    };

    const albumChanged =
      existing.title !== updatedFields.title ||
      existing.slug !== updatedFields.slug ||
      existing.categoryId !== updatedFields.categoryId ||
      existing.eventDate !== updatedFields.eventDate ||
      existing.location !== updatedFields.location ||
      existing.description !== updatedFields.description ||
      existing.curatorialNote !== updatedFields.curatorialNote ||
      existing.coverPhotoId !== updatedFields.coverPhotoId ||
      existing.isPrivate !== updatedFields.isPrivate;
    const affectedPhotos = privacyChanged
      ? photographs.filter(
          (p) => p.albumId === albumId && p.albumIsPrivate !== updatedFields.isPrivate
        )
      : [];

    if (!albumChanged && affectedPhotos.length === 0) {
      return { ok: true };
    }

    try {
      try {
        if (albumChanged) {
          const albumBatch = writeBatch(db);
          albumBatch.update(doc(db, 'albums', albumId), {
            ...updatedFields,
            updatedAt: serverTimestamp(),
          });
          await albumBatch.commit();
        }

        if (affectedPhotos.length > 0) {
          const BATCH_SIZE = 200;
          for (let i = 0; i < affectedPhotos.length; i += BATCH_SIZE) {
            const photoBatch = writeBatch(db);
            const slice = affectedPhotos.slice(i, i + BATCH_SIZE);
            for (const photo of slice) {
              photoBatch.update(doc(db, 'photographs', photo.id), {
                albumIsPrivate: updatedFields.isPrivate,
                updatedAt: serverTimestamp(),
              });
            }
            await photoBatch.commit();
          }
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `albums/${albumId}`);
      }

      const now = Date.now();
      setAlbums((prev) =>
        prev.map((a) => (a.id === albumId ? { ...a, ...updatedFields, updatedAtMs: now } : a))
      );
      if (privacyChanged) {
        setPhotographs((prev) =>
          prev.map((p) =>
            p.albumId === albumId
              ? { ...p, albumIsPrivate: updatedFields.isPrivate, updatedAtMs: now }
              : p
          )
        );
      }
      return { ok: true };
    } catch (error) {
      return { ok: false, error: formatUserFriendlyFirestoreError(error) };
    }
  };

  const deleteAlbum = async (albumId: string): Promise<MutationResult> => {
    if (!user || !isAdmin || !adminPortalUnlocked) {
      return { ok: false, error: 'Unlocked admin portal and curator sign-in required.' };
    }
    if (photographs.some((p) => p.albumId === albumId)) {
      return {
        ok: false,
        error: 'Delete or reassign all photographs inside this album before deleting it.',
      };
    }

    try {
      try {
        await deleteDoc(doc(db, 'albums', albumId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `albums/${albumId}`);
      }
      setAlbums((prev) => prev.filter((a) => a.id !== albumId));
      return { ok: true };
    } catch (error) {
      return { ok: false, error: formatUserFriendlyFirestoreError(error) };
    }
  };

  const getNextAccessionSequence = useCallback(() => {
    const yearSuffix = String(new Date().getFullYear()).slice(-2);
    const maxExistingNumber = photographs.reduce((max, photo) => {
      const match = photo.accessionNo.match(/(\d+)$/);
      const n = match ? Number(match[1]) : 0;
      return Number.isFinite(n) && n > max ? n : max;
    }, 0);
    return {
      yearSuffix,
      nextNumber: maxExistingNumber + 1,
    };
  }, [photographs]);

  const isValidStoredMediaUrl = (url: string): boolean =>
    url.startsWith('https://') ||
    url.startsWith('data:image/jpeg;base64,') ||
    url.startsWith('data:image/png;base64,') ||
    url.startsWith('data:image/webp;base64,') ||
    /^data:video\/(mp4|webm|quicktime|x-m4v);base64,/.test(url) ||
    /^firestore-video:\/\/photographs\/[a-zA-Z0-9_-]+\?ext=(mp4|webm|mov|m4v)$/.test(url) ||
    /^\/media\/videos\/[a-zA-Z0-9_-]+\.(mp4|webm|mov|m4v)$/.test(url) ||
    /^\/videos\/[a-zA-Z0-9_-]+\.(mp4|webm|mov|m4v)$/.test(url);

  const addPhotograph = async (
    input: NewPhotoInput,
    onStatus?: (status: string) => void
  ): Promise<MutationResult<Photograph>> => {
    if (!user || !isAdmin || !adminPortalUnlocked) {
      return { ok: false, error: 'Unlocked admin portal and curator sign-in required.' };
    }
    const album = albums.find((a) => a.id === input.albumId);
    const category = categories.find((c) => c.id === input.categoryId);
    if (!album || !category) {
      return { ok: false, error: 'Select a valid category and event album.' };
    }

    const title = category.name.trim().slice(0, 160);
    const caption = input.caption.trim().slice(0, 1000);
    const hasVideoFile = Boolean(input.videoFile);
    const preliminaryUrl = input.imageUrl.trim();
    const mediaType: MediaType = hasVideoFile
      ? 'video'
      : input.mediaType ?? inferMediaTypeFromUrl(preliminaryUrl);
    const id = generateId(mediaType === 'video' ? 'vid' : 'pho');

    const imageUrl = input.videoFile
      ? input.videoFile.inlineDataUrl ??
        buildChunkedVideoRefUrl('photographs', id, input.videoFile.ext)
      : preliminaryUrl;

    if (!title || !caption || !imageUrl) {
      return { ok: false, error: 'Category, caption, and photo or video file/URL are required.' };
    }
    if (!isValidStoredMediaUrl(imageUrl)) {
      return {
        ok: false,
        error: 'Media must be a compressed photo, MP4/WebM/MOV video, or a valid https:// URL.',
      };
    }
    if (imageUrl.length > 450000) {
      return {
        ok: false,
        error: 'Media payload exceeds database size limit. Compress the file or use an https:// URL.',
      };
    }

    const { yearSuffix, nextNumber } = getNextAccessionSequence();
    const accessionNo = (
      input.accessionNo?.trim() ||
      `KVD-${yearSuffix}-${String(nextNumber).padStart(3, '0')}`
    ).slice(0, 40);

    const capturedDate = (input.capturedDate.trim() || album.eventDate).slice(0, 40);
    const photographer = (input.photographer.trim() || 'KV Dahod Photography Club').slice(
      0,
      120
    );
    const cameraSpecs = input.cameraSpecs.trim().slice(0, 140);

    const needsChunkedVideo = Boolean(input.videoFile && !input.videoFile.inlineDataUrl);

    try {
      onStatus?.('Saving record to database...');
      try {
        await withFirestoreWriteTimeout(
          setDoc(doc(db, 'photographs', id), {
            accessionNo,
            title,
            caption,
            albumId: album.id,
            categoryId: category.id,
            albumIsPrivate: album.isPrivate,
            imageUrl,
            mediaType,
            aspectRatio: input.aspectRatio,
            capturedDate,
            photographer,
            cameraSpecs,
            isApproved: needsChunkedVideo ? false : Boolean(input.isApproved),
            isPublished: needsChunkedVideo ? false : Boolean(input.isPublished),
            downloadPermitted: Boolean(input.downloadPermitted),
            createdBy: user.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }),
          15000,
          'Save photograph'
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `photographs/${id}`);
      }

      if (needsChunkedVideo && input.videoFile) {
        try {
          await uploadVideoChunksToFirestore(
            'photographs',
            id,
            input.videoFile.file,
            input.videoFile.mimeType,
            user.uid,
            (done, totalChunks) => {
              onStatus?.(`Uploading video chunk ${done} of ${totalChunks}...`);
            }
          );
          if (input.isApproved || input.isPublished) {
            onStatus?.('Finalizing video visibility...');
            await withFirestoreWriteTimeout(
              updateDoc(doc(db, 'photographs', id), {
                isApproved: Boolean(input.isApproved),
                isPublished: Boolean(input.isPublished),
                updatedAt: serverTimestamp(),
              }),
              15000,
              'Finalize video visibility'
            );
          }
        } catch (chunkErr) {
          if (!isQuotaExceededError(chunkErr) && !isWriteTimeoutError(chunkErr)) {
            await deleteMediaChunksFromFirestore('photographs', id, true).catch(() => {});
            await deleteDoc(doc(db, 'photographs', id)).catch(() => {});
          }
          throw chunkErr;
        }
      }

      const now = Date.now();
      const created: Photograph = {
        id,
        accessionNo,
        title,
        caption,
        albumId: album.id,
        categoryId: category.id,
        albumIsPrivate: album.isPrivate,
        imageUrl,
        mediaType,
        aspectRatio: input.aspectRatio,
        capturedDate,
        photographer,
        cameraSpecs,
        isApproved: Boolean(input.isApproved),
        isPublished: Boolean(input.isPublished),
        downloadPermitted: Boolean(input.downloadPermitted),
        createdBy: user.uid,
        createdAtMs: now,
        updatedAtMs: now,
      };
      setPhotographs((prev) => [created, ...prev]);
      return { ok: true, data: created };
    } catch (error) {
      return { ok: false, error: formatUserFriendlyFirestoreError(error) };
    }
  };

  const bulkAddPhotographs = async (
    items: BulkUploadItemInput[],
    onProgress?: (progress: BulkUploadProgress) => void,
    shouldAbort?: () => boolean
  ): Promise<MutationResult<BulkUploadSummary>> => {
    if (!user || !isAdmin || !adminPortalUnlocked) {
      return { ok: false, error: 'Unlocked admin portal and curator sign-in required.' };
    }
    if (items.length === 0) {
      return { ok: false, error: 'Add at least one photo, video, or media URL to the bulk queue.' };
    }

    const { yearSuffix, nextNumber } = getNextAccessionSequence();
    let seq = nextNumber;

    const succeededQueueIds: string[] = [];
    const createdPhotos: Photograph[] = [];
    const failed: { queueId: string; title: string; error: string }[] = [];
    const total = items.length;

    interface PreparedBatchEntry {
      item: BulkUploadItemInput;
      id: string;
      accessionNo: string;
      displayTitle: string;
      caption: string;
      album: Album;
      category: Category;
      imageUrl: string;
      mediaType: MediaType;
      capturedDate: string;
      photographer: string;
      cameraSpecs: string;
      needsChunkedVideo: boolean;
    }

    const validEntries: PreparedBatchEntry[] = [];
    for (let i = 0; i < total; i += 1) {
      const item = items[i];
      const album = albums.find((a) => a.id === item.albumId);
      const category = categories.find((c) => c.id === item.categoryId);
      const displayTitle = category?.name.trim().slice(0, 160) || `Frame ${i + 1}`;

      if (!album || !category) {
        failed.push({
          queueId: item.queueId,
          title: displayTitle,
          error: 'Select a valid category and event album.',
        });
        continue;
      }

      const caption = item.caption.trim().slice(0, 1000);
      const hasVideoFile = Boolean(item.videoFile);
      const preliminaryUrl = item.imageUrl.trim();
      const mediaType: MediaType = hasVideoFile
        ? 'video'
        : item.mediaType ?? inferMediaTypeFromUrl(preliminaryUrl);
      const id = generateId(mediaType === 'video' ? 'vid' : 'pho');
      const imageUrl = item.videoFile
        ? item.videoFile.inlineDataUrl ??
          buildChunkedVideoRefUrl('photographs', id, item.videoFile.ext)
        : preliminaryUrl;

      if (!displayTitle || !caption || !imageUrl) {
        failed.push({
          queueId: item.queueId,
          title: displayTitle,
          error: 'Title, caption, and photo, video, or HTTPS URL are required.',
        });
        continue;
      }

      if (!isValidStoredMediaUrl(imageUrl)) {
        failed.push({
          queueId: item.queueId,
          title: displayTitle,
          error: 'Media must be a compressed photo, MP4/WebM/MOV video, or an https:// URL.',
        });
        continue;
      }

      if (imageUrl.length > 450000) {
        failed.push({
          queueId: item.queueId,
          title: displayTitle,
          error: 'Media payload exceeds database size limit.',
        });
        continue;
      }

      const accessionNo = (
        item.accessionNo?.trim() ||
        `KVD-${yearSuffix}-${String(seq).padStart(3, '0')}`
      ).slice(0, 40);
      seq += 1;

      validEntries.push({
        item,
        id,
        accessionNo,
        displayTitle,
        caption,
        album,
        category,
        imageUrl,
        mediaType,
        capturedDate: (item.capturedDate.trim() || album.eventDate).slice(0, 40),
        photographer: (item.photographer.trim() || 'KV Dahod Photography Club').slice(
          0,
          120
        ),
        cameraSpecs: item.cameraSpecs.trim().slice(0, 140),
        needsChunkedVideo: Boolean(item.videoFile && !item.videoFile.inlineDataUrl),
      });
    }

    const buildPhotographObject = (entry: PreparedBatchEntry, now: number): Photograph => ({
      id: entry.id,
      accessionNo: entry.accessionNo,
      title: entry.displayTitle,
      caption: entry.caption,
      albumId: entry.album.id,
      categoryId: entry.category.id,
      albumIsPrivate: entry.album.isPrivate,
      imageUrl: entry.imageUrl,
      mediaType: entry.mediaType,
      aspectRatio: entry.item.aspectRatio,
      capturedDate: entry.capturedDate,
      photographer: entry.photographer,
      cameraSpecs: entry.cameraSpecs,
      isApproved: Boolean(entry.item.isApproved),
      isPublished: Boolean(entry.item.isPublished),
      downloadPermitted: Boolean(entry.item.downloadPermitted),
      createdBy: user.uid,
      createdAtMs: now,
      updatedAtMs: now,
    });

    const buildFirestorePayload = (entry: PreparedBatchEntry) => ({
      accessionNo: entry.accessionNo,
      title: entry.displayTitle,
      caption: entry.caption,
      albumId: entry.album.id,
      categoryId: entry.category.id,
      albumIsPrivate: entry.album.isPrivate,
      imageUrl: entry.imageUrl,
      mediaType: entry.mediaType,
      aspectRatio: entry.item.aspectRatio,
      capturedDate: entry.capturedDate,
      photographer: entry.photographer,
      cameraSpecs: entry.cameraSpecs,
      isApproved: Boolean(entry.item.isApproved),
      isPublished: Boolean(entry.item.isPublished),
      downloadPermitted: Boolean(entry.item.downloadPermitted),
      createdBy: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const BATCH_LIMIT = 40;
    let processedValid = 0;

    const failRemaining = (fromIndex: number, reason: string) => {
      for (let k = fromIndex; k < validEntries.length; k += 1) {
        failed.push({
          queueId: validEntries[k].item.queueId,
          title: validEntries[k].displayTitle,
          error: reason,
        });
      }
    };

    let idx = 0;
    while (idx < validEntries.length) {
      if (shouldAbort?.()) {
        failRemaining(idx, 'Upload stopped by curator.');
        break;
      }

      const current = validEntries[idx];

      // Chunked video item: upload record + stream chunks with progress
      if (current.needsChunkedVideo && current.item.videoFile) {
        onProgress?.({
          completed: processedValid,
          total: validEntries.length,
          currentTitle: `${current.displayTitle} (starting video...)`,
        });

        try {
          const initialPayload = buildFirestorePayload(current);
          try {
            await withFirestoreWriteTimeout(
              setDoc(doc(db, 'photographs', current.id), {
                ...initialPayload,
                isApproved: false,
                isPublished: false,
              }),
              15000,
              `Save video record (${current.accessionNo})`
            );
          } catch (error) {
            handleFirestoreError(error, OperationType.CREATE, `photographs/${current.id}`);
          }

          try {
            await uploadVideoChunksToFirestore(
              'photographs',
              current.id,
              current.item.videoFile.file,
              current.item.videoFile.mimeType,
              user.uid,
              (doneChunks, totalChunks) => {
                onProgress?.({
                  completed: processedValid,
                  total: validEntries.length,
                  currentTitle: `${current.displayTitle} (chunk ${doneChunks}/${totalChunks})`,
                });
              },
              shouldAbort
            );
            if (current.item.isApproved || current.item.isPublished) {
              await withFirestoreWriteTimeout(
                updateDoc(doc(db, 'photographs', current.id), {
                  isApproved: Boolean(current.item.isApproved),
                  isPublished: Boolean(current.item.isPublished),
                  updatedAt: serverTimestamp(),
                }),
                15000,
                `Publish video (${current.accessionNo})`
              );
            }
          } catch (chunkErr) {
            if (!isQuotaExceededError(chunkErr) && !isWriteTimeoutError(chunkErr)) {
              await deleteMediaChunksFromFirestore('photographs', current.id, true).catch(() => {});
              await deleteDoc(doc(db, 'photographs', current.id)).catch(() => {});
            }
            throw chunkErr;
          }

          createdPhotos.push(buildPhotographObject(current, Date.now()));
          succeededQueueIds.push(current.item.queueId);
          processedValid += 1;
          idx += 1;
        } catch (error) {
          const msg = formatUserFriendlyFirestoreError(error);
          failed.push({
            queueId: current.item.queueId,
            title: current.displayTitle,
            error: msg,
          });
          processedValid += 1;
          idx += 1;
          if (
            isQuotaExceededError(error) ||
            isWriteTimeoutError(error) ||
            shouldAbort?.()
          ) {
            failRemaining(idx, msg);
            break;
          }
        }
        continue;
      }

      // Non-chunked items (compressed images, inline clips, HTTPS URLs): commit in fast batches of up to 40
      const batchSlice: PreparedBatchEntry[] = [];
      let approxBytes = 0;
      while (
        idx + batchSlice.length < validEntries.length &&
        batchSlice.length < BATCH_LIMIT &&
        !validEntries[idx + batchSlice.length].needsChunkedVideo
      ) {
        const candidate = validEntries[idx + batchSlice.length];
        const nextBytes = approxBytes + candidate.imageUrl.length + 1024;
        if (batchSlice.length > 0 && nextBytes > 1_600_000) {
          break;
        }
        batchSlice.push(candidate);
        approxBytes = nextBytes;
      }

      onProgress?.({
        completed: processedValid,
        total: validEntries.length,
        currentTitle:
          batchSlice.length > 1
            ? `Saving batch of ${batchSlice.length} items...`
            : batchSlice[0].displayTitle,
      });

      try {
        try {
          const batch = writeBatch(db);
          for (const entry of batchSlice) {
            batch.set(doc(db, 'photographs', entry.id), buildFirestorePayload(entry));
          }
          await withFirestoreWriteTimeout(
            batch.commit(),
            30000,
            `Batch upload (${batchSlice.length} items)`
          );
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, 'photographs');
        }

        const now = Date.now();
        for (const entry of batchSlice) {
          createdPhotos.push(buildPhotographObject(entry, now));
          succeededQueueIds.push(entry.item.queueId);
        }
        processedValid += batchSlice.length;
        idx += batchSlice.length;
      } catch (error) {
        const formattedErr = formatUserFriendlyFirestoreError(error);
        const isHardStop =
          isQuotaExceededError(error) ||
          formattedErr.toLowerCase().includes('timed out') ||
          Boolean(shouldAbort?.());

        if (isHardStop) {
          failRemaining(idx, formattedErr);
          break;
        }

        // Fall back to individual writes only if a specific item in a non-quota batch failed
        for (const entry of batchSlice) {
          if (shouldAbort?.()) {
            failed.push({
              queueId: entry.item.queueId,
              title: entry.displayTitle,
              error: 'Upload stopped by curator.',
            });
            continue;
          }
          try {
            try {
              await withFirestoreWriteTimeout(
                setDoc(doc(db, 'photographs', entry.id), buildFirestorePayload(entry)),
                15000,
                `Save ${entry.accessionNo}`
              );
            } catch (singleErr) {
              handleFirestoreError(singleErr, OperationType.CREATE, `photographs/${entry.id}`);
            }
            createdPhotos.push(buildPhotographObject(entry, Date.now()));
            succeededQueueIds.push(entry.item.queueId);
          } catch (singleErr) {
            const singleMsg = formatUserFriendlyFirestoreError(singleErr);
            failed.push({
              queueId: entry.item.queueId,
              title: entry.displayTitle,
              error: singleMsg,
            });
            if (isQuotaExceededError(singleErr) || singleMsg.toLowerCase().includes('timed out')) {
              const remIdx = idx + batchSlice.indexOf(entry) + 1;
              failRemaining(remIdx, singleMsg);
              idx = validEntries.length;
              break;
            }
          }
        }
        if (idx < validEntries.length) {
          processedValid += batchSlice.length;
          idx += batchSlice.length;
        }
      }
    }

    if (createdPhotos.length > 0) {
      setPhotographs((prev) => [...createdPhotos.reverse(), ...prev]);
    }
    onProgress?.({ completed: validEntries.length, total: validEntries.length, currentTitle: '' });
    return { ok: true, data: { succeededQueueIds, failed } };
  };

  const updatePhotograph = async (
    photoId: string,
    input: UpdatePhotoInput
  ): Promise<MutationResult> => {
    if (!user || !isAdmin || !adminPortalUnlocked) {
      return { ok: false, error: 'Unlocked admin portal and curator sign-in required.' };
    }
    const album = albums.find((a) => a.id === input.albumId);
    const category = categories.find((c) => c.id === input.categoryId);
    if (!album || !category) {
      return { ok: false, error: 'Invalid album or category selection.' };
    }
    const title = category.name.trim().slice(0, 160);
    const caption = input.caption.trim().slice(0, 1000);
    if (!title || !caption) {
      return { ok: false, error: 'Category and caption are required.' };
    }

    const updatedFields = {
      title,
      caption,
      albumId: album.id,
      categoryId: category.id,
      albumIsPrivate: album.isPrivate,
      capturedDate: input.capturedDate.trim().slice(0, 40) || album.eventDate,
      photographer: input.photographer.trim().slice(0, 120) || 'KV Dahod Photography Club',
      cameraSpecs: input.cameraSpecs.trim().slice(0, 140),
      aspectRatio: input.aspectRatio,
      isApproved: Boolean(input.isApproved),
      isPublished: Boolean(input.isPublished),
      downloadPermitted: Boolean(input.downloadPermitted),
    };

    try {
      try {
        await updateDoc(doc(db, 'photographs', photoId), {
          ...updatedFields,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `photographs/${photoId}`);
      }

      const now = Date.now();
      setPhotographs((prev) =>
        prev.map((p) =>
          p.id === photoId ? { ...p, ...updatedFields, updatedAtMs: now } : p
        )
      );
      return { ok: true };
    } catch (error) {
      return { ok: false, error: formatUserFriendlyFirestoreError(error) };
    }
  };

  const togglePhotoApproval = async (photoId: string): Promise<MutationResult> => {
    if (!user || !isAdmin || !adminPortalUnlocked) {
      return { ok: false, error: 'Unlocked admin portal and curator sign-in required.' };
    }
    const photo = photographs.find((p) => p.id === photoId);
    if (!photo) return { ok: false, error: 'Photograph not found.' };

    const cat = categories.find((c) => c.id === photo.categoryId);
    const syncedTitle = cat ? cat.name.trim().slice(0, 160) : photo.title;
    const nextApproved = !photo.isApproved;
    try {
      try {
        await updateDoc(doc(db, 'photographs', photoId), {
          title: syncedTitle,
          isApproved: nextApproved,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `photographs/${photoId}`);
      }

      const now = Date.now();
      setPhotographs((prev) =>
        prev.map((p) =>
          p.id === photoId
            ? { ...p, title: syncedTitle, isApproved: nextApproved, updatedAtMs: now }
            : p
        )
      );
      return { ok: true };
    } catch (error) {
      return { ok: false, error: formatUserFriendlyFirestoreError(error) };
    }
  };

  const togglePhotoPublished = async (photoId: string): Promise<MutationResult> => {
    if (!user || !isAdmin || !adminPortalUnlocked) {
      return { ok: false, error: 'Unlocked admin portal and curator sign-in required.' };
    }
    const photo = photographs.find((p) => p.id === photoId);
    if (!photo) return { ok: false, error: 'Photograph not found.' };

    const cat = categories.find((c) => c.id === photo.categoryId);
    const syncedTitle = cat ? cat.name.trim().slice(0, 160) : photo.title;
    const nextPublished = !photo.isPublished;
    try {
      try {
        await updateDoc(doc(db, 'photographs', photoId), {
          title: syncedTitle,
          isPublished: nextPublished,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `photographs/${photoId}`);
      }

      const now = Date.now();
      setPhotographs((prev) =>
        prev.map((p) =>
          p.id === photoId
            ? { ...p, title: syncedTitle, isPublished: nextPublished, updatedAtMs: now }
            : p
        )
      );
      return { ok: true };
    } catch (error) {
      return { ok: false, error: formatUserFriendlyFirestoreError(error) };
    }
  };

  const togglePhotoDownload = async (photoId: string): Promise<MutationResult> => {
    if (!user || !isAdmin || !adminPortalUnlocked) {
      return { ok: false, error: 'Unlocked admin portal and curator sign-in required.' };
    }
    const photo = photographs.find((p) => p.id === photoId);
    if (!photo) return { ok: false, error: 'Photograph not found.' };

    const cat = categories.find((c) => c.id === photo.categoryId);
    const syncedTitle = cat ? cat.name.trim().slice(0, 160) : photo.title;
    const nextDownload = !photo.downloadPermitted;
    try {
      try {
        await updateDoc(doc(db, 'photographs', photoId), {
          title: syncedTitle,
          downloadPermitted: nextDownload,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `photographs/${photoId}`);
      }

      const now = Date.now();
      setPhotographs((prev) =>
        prev.map((p) =>
          p.id === photoId
            ? { ...p, title: syncedTitle, downloadPermitted: nextDownload, updatedAtMs: now }
            : p
        )
      );
      return { ok: true };
    } catch (error) {
      return { ok: false, error: formatUserFriendlyFirestoreError(error) };
    }
  };

  const deletePhotograph = async (photoId: string): Promise<MutationResult> => {
    if (!user || !isAdmin || !adminPortalUnlocked) {
      return { ok: false, error: 'Unlocked admin portal and curator sign-in required.' };
    }
    const targetPhoto = photographs.find((p) => p.id === photoId);
    try {
      if (targetPhoto && isChunkedFirestoreVideoUrl(targetPhoto.imageUrl)) {
        invalidateResolvedMediaUrl(targetPhoto.imageUrl);
        await deleteMediaChunksFromFirestore('photographs', photoId);
      }

      try {
        await deleteDoc(doc(db, 'photographs', photoId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `photographs/${photoId}`);
      }

      const albumsWithCover = albums.filter((a) => a.coverPhotoId === photoId);
      if (albumsWithCover.length > 0) {
        try {
          const batch = writeBatch(db);
          for (const alb of albumsWithCover) {
            batch.update(doc(db, 'albums', alb.id), {
              coverPhotoId: '',
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, 'albums');
        }
      }

      const now = Date.now();
      setPhotographs((prev) => prev.filter((p) => p.id !== photoId));
      setAlbums((prev) =>
        prev.map((a) =>
          a.coverPhotoId === photoId ? { ...a, coverPhotoId: '', updatedAtMs: now } : a
        )
      );

      return { ok: true };
    } catch (error) {
      return { ok: false, error: formatUserFriendlyFirestoreError(error) };
    }
  };

  const bulkUpdatePhotographs = async (
    photoIds: string[],
    input: BulkPhotoUpdateInput,
    onProgress?: (done: number, total: number) => void
  ): Promise<MutationResult<{ updatedCount: number }>> => {
    if (!user || !isAdmin || !adminPortalUnlocked) {
      return { ok: false, error: 'Unlocked admin portal and curator sign-in required.' };
    }
    const uniqueIds = Array.from(
      new Set(photoIds.filter((id) => photographs.some((p) => p.id === id)))
    );
    if (uniqueIds.length === 0) {
      return { ok: false, error: 'Select at least one frame to update.' };
    }

    const targetAlbum =
      input.albumId !== undefined
        ? albums.find((a) => a.id === input.albumId)
        : undefined;
    if (input.albumId !== undefined && !targetAlbum) {
      return { ok: false, error: 'Selected album was not found.' };
    }

    const targetCategory =
      input.categoryId !== undefined
        ? categories.find((c) => c.id === input.categoryId)
        : undefined;
    if (input.categoryId !== undefined && !targetCategory) {
      return { ok: false, error: 'Selected category was not found.' };
    }

    const firestorePatch: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    const localPatch: Partial<Photograph> = {};

    if (typeof input.isApproved === 'boolean') {
      firestorePatch.isApproved = input.isApproved;
      localPatch.isApproved = input.isApproved;
    }
    if (typeof input.isPublished === 'boolean') {
      firestorePatch.isPublished = input.isPublished;
      localPatch.isPublished = input.isPublished;
    }
    if (typeof input.downloadPermitted === 'boolean') {
      firestorePatch.downloadPermitted = input.downloadPermitted;
      localPatch.downloadPermitted = input.downloadPermitted;
    }
    if (targetAlbum) {
      firestorePatch.albumId = targetAlbum.id;
      firestorePatch.albumIsPrivate = targetAlbum.isPrivate;
      localPatch.albumId = targetAlbum.id;
      localPatch.albumIsPrivate = targetAlbum.isPrivate;
    }
    if (targetCategory) {
      const syncedTitle = targetCategory.name.trim().slice(0, 160);
      firestorePatch.categoryId = targetCategory.id;
      firestorePatch.title = syncedTitle;
      localPatch.categoryId = targetCategory.id;
      localPatch.title = syncedTitle;
    }

    if (Object.keys(localPatch).length === 0) {
      return { ok: false, error: 'No bulk changes specified.' };
    }

    const photosToUpdate = uniqueIds
      .map((id) => photographs.find((p) => p.id === id))
      .filter((photo): photo is Photograph => {
        if (!photo) return false;
        if (
          typeof localPatch.isApproved === 'boolean' &&
          photo.isApproved !== localPatch.isApproved
        ) {
          return true;
        }
        if (
          typeof localPatch.isPublished === 'boolean' &&
          photo.isPublished !== localPatch.isPublished
        ) {
          return true;
        }
        if (
          typeof localPatch.downloadPermitted === 'boolean' &&
          photo.downloadPermitted !== localPatch.downloadPermitted
        ) {
          return true;
        }
        if (
          localPatch.albumId !== undefined &&
          (photo.albumId !== localPatch.albumId ||
            photo.albumIsPrivate !== localPatch.albumIsPrivate)
        ) {
          return true;
        }
        if (
          localPatch.categoryId !== undefined &&
          (photo.categoryId !== localPatch.categoryId ||
            photo.title !== localPatch.title)
        ) {
          return true;
        }
        return false;
      });

    if (photosToUpdate.length === 0) {
      return { ok: true, data: { updatedCount: 0 } };
    }

    try {
      const BATCH_SIZE = 200;
      const total = photosToUpdate.length;
      onProgress?.(0, total);

      for (let i = 0; i < total; i += BATCH_SIZE) {
        const chunk = photosToUpdate.slice(i, i + BATCH_SIZE);
        try {
          const batch = writeBatch(db);
          for (const photo of chunk) {
            batch.update(doc(db, 'photographs', photo.id), firestorePatch);
          }
          await withFirestoreWriteTimeout(batch.commit(), 20000, 'Bulk update');
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, 'photographs');
        }
        onProgress?.(Math.min(i + chunk.length, total), total);
      }

      const updatedIdSet = new Set(photosToUpdate.map((p) => p.id));
      const now = Date.now();
      setPhotographs((prev) =>
        prev.map((p) =>
          updatedIdSet.has(p.id) ? { ...p, ...localPatch, updatedAtMs: now } : p
        )
      );

      return { ok: true, data: { updatedCount: photosToUpdate.length } };
    } catch (error) {
      return { ok: false, error: formatUserFriendlyFirestoreError(error) };
    }
  };

  const bulkDeletePhotographs = async (
    photoIds: string[],
    onProgress?: (done: number, total: number) => void
  ): Promise<MutationResult<{ deletedCount: number }>> => {
    if (!user || !isAdmin || !adminPortalUnlocked) {
      return { ok: false, error: 'Unlocked admin portal and curator sign-in required.' };
    }
    const targetPhotos = Array.from(new Set(photoIds))
      .map((id) => photographs.find((p) => p.id === id))
      .filter((p): p is Photograph => Boolean(p));

    if (targetPhotos.length === 0) {
      return { ok: false, error: 'Select at least one frame to delete.' };
    }

    try {
      const total = targetPhotos.length;
      let completed = 0;
      onProgress?.(0, total);

      for (const photo of targetPhotos) {
        if (isChunkedFirestoreVideoUrl(photo.imageUrl)) {
          invalidateResolvedMediaUrl(photo.imageUrl);
          await deleteMediaChunksFromFirestore('photographs', photo.id);
        }
      }

      const BATCH_SIZE = 200;
      for (let i = 0; i < targetPhotos.length; i += BATCH_SIZE) {
        const chunk = targetPhotos.slice(i, i + BATCH_SIZE);
        try {
          const batch = writeBatch(db);
          for (const photo of chunk) {
            batch.delete(doc(db, 'photographs', photo.id));
          }
          await withFirestoreWriteTimeout(batch.commit(), 20000, 'Bulk delete');
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, 'photographs');
        }
        completed += chunk.length;
        onProgress?.(completed, total);
      }

      const deletedIdSet = new Set(targetPhotos.map((p) => p.id));
      const affectedAlbums = albums.filter((a) => deletedIdSet.has(a.coverPhotoId));
      for (let i = 0; i < affectedAlbums.length; i += BATCH_SIZE) {
        const chunk = affectedAlbums.slice(i, i + BATCH_SIZE);
        try {
          const batch = writeBatch(db);
          for (const alb of chunk) {
            batch.update(doc(db, 'albums', alb.id), {
              coverPhotoId: '',
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, 'albums');
        }
      }

      const now = Date.now();
      setPhotographs((prev) => prev.filter((p) => !deletedIdSet.has(p.id)));
      if (affectedAlbums.length > 0) {
        setAlbums((prev) =>
          prev.map((a) =>
            deletedIdSet.has(a.coverPhotoId)
              ? { ...a, coverPhotoId: '', updatedAtMs: now }
              : a
          )
        );
      }

      return { ok: true, data: { deletedCount: targetPhotos.length } };
    } catch (error) {
      return { ok: false, error: formatUserFriendlyFirestoreError(error) };
    }
  };

  const submitRequest = async (
    input: NewRequestInput
  ): Promise<MutationResult<CorrectionRequest>> => {
    const requesterName = input.requesterName.trim().slice(0, 120);
    const requesterRole = input.requesterRole.trim().slice(0, 80);
    const contactEmail = input.contactEmail.trim().slice(0, 160);
    const details = input.details.trim().slice(0, 2000);

    if (!requesterName || !contactEmail || !details) {
      return { ok: false, error: 'Please complete your name, email, and request details.' };
    }
    if (!/^.+@.+\..+$/.test(contactEmail)) {
      return { ok: false, error: 'Please provide a valid email address.' };
    }

    const id = generateId('req');
    const codeNum = Math.floor(1000 + Math.random() * 9000);
    const referenceCode = `KVD-REQ-${codeNum}`;

    const payload = {
      referenceCode,
      photoId: (input.photoId ?? '').slice(0, 128),
      accessionNo: (input.accessionNo ?? '').slice(0, 40),
      photoTitle: (input.photoTitle ?? '').slice(0, 160),
      requesterName,
      requesterRole: requesterRole || 'Visitor',
      contactEmail,
      requestType: input.requestType,
      details,
      status: 'open' as const,
    };

    try {
      try {
        await setDoc(doc(db, 'requests', id), {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `requests/${id}`);
      }

      const now = Date.now();
      const created: CorrectionRequest = {
        id,
        ...payload,
        submittedAt: formatDateFromMs(now),
        createdAtMs: now,
        updatedAtMs: now,
      };
      if (isAdmin) {
        setRequests((prev) => [created, ...prev]);
      }
      return { ok: true, data: created };
    } catch (error) {
      return {
        ok: false,
        error: formatUserFriendlyFirestoreError(error, 'public'),
      };
    }
  };

  const toggleRequestStatus = async (requestId: string): Promise<MutationResult> => {
    if (!user || !isAdmin || !adminPortalUnlocked) {
      return { ok: false, error: 'Unlocked admin portal and curator sign-in required.' };
    }
    const req = requests.find((r) => r.id === requestId);
    if (!req) return { ok: false, error: 'Request not found.' };

    const nextStatus = req.status === 'open' ? 'resolved' : 'open';
    try {
      try {
        await updateDoc(doc(db, 'requests', requestId), {
          status: nextStatus,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `requests/${requestId}`);
      }

      const now = Date.now();
      setRequests((prev) =>
        prev.map((r) =>
          r.id === requestId ? { ...r, status: nextStatus, updatedAtMs: now } : r
        )
      );
      return { ok: true };
    } catch (error) {
      return { ok: false, error: formatUserFriendlyFirestoreError(error) };
    }
  };

  const deleteRequest = async (requestId: string): Promise<MutationResult> => {
    if (!user || !isAdmin || !adminPortalUnlocked) {
      return { ok: false, error: 'Unlocked admin portal and curator sign-in required.' };
    }
    try {
      try {
        await deleteDoc(doc(db, 'requests', requestId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `requests/${requestId}`);
      }
      setRequests((prev) => prev.filter((r) => r.id !== requestId));
      return { ok: true };
    } catch (error) {
      return { ok: false, error: formatUserFriendlyFirestoreError(error) };
    }
  };

  const isValidCoverMediaUrl = (url: string): boolean =>
    url.startsWith('https://') ||
    url.startsWith('data:image/jpeg;base64,') ||
    url.startsWith('data:image/png;base64,') ||
    url.startsWith('data:image/webp;base64,') ||
    /^data:video\/(mp4|webm|quicktime|x-m4v);base64,/.test(url) ||
    /^firestore-video:\/\/(photographs\/[a-zA-Z0-9_-]+|site_settings\/cover)\?ext=(mp4|webm|mov|m4v)$/.test(
      url
    ) ||
    /^\/media\/videos\/[a-zA-Z0-9_-]+\.(mp4|webm|mov|m4v)$/.test(url) ||
    /^\/videos\/[a-zA-Z0-9_-]+\.(mp4|webm|mov|m4v)$/.test(url);

  const updateCoverSettings = async (
    input: CoverSettingsInput,
    onStatus?: (status: string) => void
  ): Promise<MutationResult> => {
    if (!user || !isAdmin || !adminPortalUnlocked) {
      return { ok: false, error: 'Unlocked admin portal and curator sign-in required.' };
    }

    const eyebrow = input.eyebrow.trim().slice(0, 140);
    const headline = input.headline.trim().slice(0, 160);
    const description = input.description.trim().slice(0, 600);
    const primaryCtaLabel = input.primaryCtaLabel.trim().slice(0, 60);
    const secondaryCtaLabel = input.secondaryCtaLabel.trim().slice(0, 60);
    const mediaUrl = input.videoFile
      ? input.videoFile.inlineDataUrl ??
        buildChunkedVideoRefUrl('site_settings', 'cover', input.videoFile.ext)
      : input.mediaUrl.trim();

    if (
      !eyebrow ||
      !headline ||
      !description ||
      !primaryCtaLabel ||
      !secondaryCtaLabel
    ) {
      return {
        ok: false,
        error: 'Eyebrow, headline, description, and both button labels are required.',
      };
    }

    if (!mediaUrl || !isValidCoverMediaUrl(mediaUrl)) {
      return {
        ok: false,
        error: 'Cover media must be an uploaded photo, uploaded MP4/WebM/MOV video, /videos/* clip, or https:// URL.',
      };
    }

    if (mediaUrl.length > 450000) {
      return {
        ok: false,
        error: 'Cover media exceeds database size limit. Compress it or use an https:// URL.',
      };
    }

    const mediaType: MediaType = input.videoFile
      ? 'video'
      : input.mediaType === 'image'
      ? 'image'
      : 'video';
    const videoMode: CoverVideoMode = input.videoMode === 'loop' ? 'loop' : 'scroll';
    const coverData = {
      eyebrow,
      headline,
      description,
      primaryCtaLabel,
      secondaryCtaLabel,
      mediaType,
      mediaUrl,
      videoMode,
    };

    const coverUnchanged =
      !input.videoFile &&
      coverSettings.eyebrow === coverData.eyebrow &&
      coverSettings.headline === coverData.headline &&
      coverSettings.description === coverData.description &&
      coverSettings.primaryCtaLabel === coverData.primaryCtaLabel &&
      coverSettings.secondaryCtaLabel === coverData.secondaryCtaLabel &&
      coverSettings.mediaType === coverData.mediaType &&
      coverSettings.mediaUrl === coverData.mediaUrl &&
      coverSettings.videoMode === coverData.videoMode;
    if (coverUnchanged) {
      return { ok: true };
    }

    const path = 'site_settings/cover';
    try {
      const hadChunkedCover = isChunkedFirestoreVideoUrl(coverSettings.mediaUrl);
      if (hadChunkedCover || input.videoFile) {
        if (coverSettings.mediaUrl) {
          invalidateResolvedMediaUrl(coverSettings.mediaUrl);
        }
        invalidateResolvedMediaUrl(mediaUrl);
        if (hadChunkedCover) {
          onStatus?.('Clearing previous cover video...');
          await deleteMediaChunksFromFirestore('site_settings', 'cover');
        }
      }

      onStatus?.('Saving cover settings...');
      try {
        await withFirestoreWriteTimeout(
          setDoc(doc(db, 'site_settings', 'cover'), {
            ...coverData,
            updatedBy: user.uid,
            updatedAt: serverTimestamp(),
          }),
          15000,
          'Save cover page'
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }

      if (input.videoFile && !input.videoFile.inlineDataUrl) {
        await uploadVideoChunksToFirestore(
          'site_settings',
          'cover',
          input.videoFile.file,
          input.videoFile.mimeType,
          user.uid,
          (doneChunks, totalChunks) => {
            onStatus?.(`Uploading cover video chunk ${doneChunks} of ${totalChunks}...`);
          }
        );
      }

      const nextCover: CoverPageSettings = {
        ...coverData,
        updatedBy: user.uid,
        updatedAtMs: Date.now(),
      };
      setCoverSettings(nextCover);
      writeCachedCoverSettings(nextCover);
      return { ok: true };
    } catch (error) {
      return { ok: false, error: formatUserFriendlyFirestoreError(error) };
    }
  };

  const resetCoverSettings = async (): Promise<MutationResult> => {
    if (!user || !isAdmin || !adminPortalUnlocked) {
      return { ok: false, error: 'Unlocked admin portal and curator sign-in required.' };
    }
    try {
      if (isChunkedFirestoreVideoUrl(coverSettings.mediaUrl)) {
        invalidateResolvedMediaUrl(coverSettings.mediaUrl);
        await deleteMediaChunksFromFirestore('site_settings', 'cover').catch(() => {});
      }

      try {
        await deleteDoc(doc(db, 'site_settings', 'cover'));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, 'site_settings/cover');
      }

      setCoverSettings(DEFAULT_COVER_SETTINGS);
      writeCachedCoverSettings(null);
      return { ok: true };
    } catch (error) {
      return { ok: false, error: formatUserFriendlyFirestoreError(error) };
    }
  };

  return (
    <ArchiveContext.Provider
      value={{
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
        isLoading,
        dbError,
        archiveOpenCount,
        categories,
        albums: visibleAlbums,
        allPhotographs: photographs,
        publicPhotographs,
        requests,
        coverSettings,
        coverLoaded,
        ensureArchiveLoaded,
        ensureAdminDataLoaded,
        signInWithGoogle,
        signOutUser,
        retryConnection,
        getCategoryById,
        getAlbumById,
        getAlbumPublicPhotos,
        getAlbumCoverPhoto,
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
        submitRequest,
        toggleRequestStatus,
        deleteRequest,
        updateCoverSettings,
        resetCoverSettings,
      }}
    >
      {children}
    </ArchiveContext.Provider>
  );
}

export function useArchive(): ArchiveContextValue {
  const ctx = useContext(ArchiveContext);
  if (!ctx) {
    throw new Error('useArchive must be used inside ArchiveProvider');
  }
  return ctx;
}
