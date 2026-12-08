import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  DocumentData,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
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
  db,
  formatUserFriendlyFirestoreError,
  googleProvider,
  handleFirestoreError,
  isAuthorizedAdminEmail,
  mapFirebaseUser,
  OperationType,
  testConnection,
} from '../firebase';
import {
  Album,
  AuthorizedViewer,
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

const COVER_CACHE_STORAGE_KEY = 'kvd_cover_settings_firebase_v1';
const COVER_SYNC_AT_KEY = 'kvd_cover_sync_at_firebase_v1';
const ARCHIVE_SYNC_META_KEY = 'kvd_archive_sync_meta_firebase_v1';
const ADMIN_UNLOCK_SESSION_PREFIX = 'kvd_admin_unlocked_firebase_';
const COVER_SYNC_TTL_MS = 30 * 60 * 1000;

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

export interface NewAuthorizedViewerInput {
  email: string;
  name: string;
  role: string;
}

export interface CoverSettingsInput {
  eyebrow: string;
  headline: string;
  description: string;
  primaryCtaLabel: string;
  secondaryCtaLabel: string;
  mediaType: MediaType;
  mediaUrl: string;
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
  isAuthorizedViewer: boolean;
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
  categories: Category[];
  albums: Album[];
  allPhotographs: Photograph[];
  publicPhotographs: Photograph[];
  requests: CorrectionRequest[];
  authorizedViewers: AuthorizedViewer[];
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
  addPhotograph: (input: NewPhotoInput) => Promise<MutationResult<Photograph>>;
  bulkAddPhotographs: (
    items: BulkUploadItemInput[],
    onProgress?: (progress: BulkUploadProgress) => void
  ) => Promise<MutationResult<BulkUploadSummary>>;
  updatePhotograph: (
    photoId: string,
    input: UpdatePhotoInput
  ) => Promise<MutationResult>;
  togglePhotoApproval: (photoId: string) => Promise<MutationResult>;
  togglePhotoPublished: (photoId: string) => Promise<MutationResult>;
  togglePhotoDownload: (photoId: string) => Promise<MutationResult>;
  deletePhotograph: (photoId: string) => Promise<MutationResult>;
  submitRequest: (
    input: NewRequestInput
  ) => Promise<MutationResult<CorrectionRequest>>;
  toggleRequestStatus: (requestId: string) => Promise<MutationResult>;
  deleteRequest: (requestId: string) => Promise<MutationResult>;
  addAuthorizedViewer: (
    input: NewAuthorizedViewerInput
  ) => Promise<MutationResult<AuthorizedViewer>>;
  toggleAuthorizedViewerActive: (viewerId: string) => Promise<MutationResult>;
  deleteAuthorizedViewer: (viewerId: string) => Promise<MutationResult>;
  updateCoverSettings: (input: CoverSettingsInput) => Promise<MutationResult>;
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

function mapAuthorizedViewerDoc(id: string, data: DocumentData): AuthorizedViewer {
  return {
    id,
    email: String(data.email ?? ''),
    name: String(data.name ?? ''),
    role: String(data.role ?? ''),
    isActive: Boolean(data.isActive),
    grantedBy: String(data.grantedBy ?? ''),
    createdAtMs: toMillis(data.createdAt),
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
  const [viewerRecordActive, setViewerRecordActive] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [adminPassMode, setAdminPassMode] = useState<AdminPassMode>('loading');
  const [adminLockError, setAdminLockError] = useState<string | null>(null);
  const [adminLockRecord, setAdminLockRecord] = useState<AdminLockRecord | null>(null);
  const [adminPortalUnlocked, setAdminPortalUnlocked] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);

  const [categories, setCategories] = useState<Category[]>([]);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [photographs, setPhotographs] = useState<Photograph[]>([]);
  const [requests, setRequests] = useState<CorrectionRequest[]>([]);
  const [authorizedViewers, setAuthorizedViewers] = useState<AuthorizedViewer[]>([]);

  const cachedInitialCover = useMemo(() => readCachedCoverSettings(), []);
  const [coverSettings, setCoverSettings] = useState<CoverPageSettings>(
    cachedInitialCover ?? DEFAULT_COVER_SETTINGS
  );
  const [coverLoaded, setCoverLoaded] = useState(true);

  const archiveLoadedRef = useRef<{ loaded: boolean; isAdmin: boolean }>({
    loaded: false,
    isAdmin: false,
  });
  const archivePromiseRef = useRef<Promise<void> | null>(null);
  const adminLoadedRef = useRef(false);
  const adminPromiseRef = useRef<Promise<void> | null>(null);

  useEffect(() => {
    void testConnection().then((res) => {
      if (!res.ok && res.error) {
        setDbError((prev) => prev ?? res.error ?? null);
      }
    });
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
        handleFirestoreError(error, OperationType.GET, path);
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
      void refreshAdminPortalStatus();
    } else {
      setAdminLockRecord(null);
      setAdminPortalUnlocked(false);
      setAdminLockError(null);
      setAdminPassMode('loading');
    }
  }, [authReady, isAdmin, user, refreshAdminPortalStatus]);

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
            handleFirestoreError(error, OperationType.GET, path);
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
    adminLoadedRef.current = false;
    setRequests([]);
    setAuthorizedViewers([]);
  }, [user]);

  useEffect(() => {
    let active = true;

    const resolveSessionUser = async (mapped: AuthUser | null) => {
      if (!active) return;
      setAuthError(null);
      setUser(mapped);

      if (!mapped || !mapped.emailVerified) {
        setIsAdmin(false);
        setViewerRecordActive(false);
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
      try {
        let adminSnap;
        try {
          adminSnap = await getDoc(doc(db, 'admins', mapped.uid));
        } catch (error) {
          handleFirestoreError(error, OperationType.GET, adminDocPath);
        }
        if (!active) return;
        const hasAdmin = adminSnap.exists();
        setIsAdmin(hasAdmin);
        if (!hasAdmin) {
          setAdminPortalUnlocked(false);
          setAdminLockRecord(null);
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
          handleFirestoreError(error, OperationType.GET, path);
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

  useEffect(() => {
    if (!authReady) return;
    if (isAdmin) {
      setViewerRecordActive(true);
      return;
    }
    if (!user || !user.emailVerified || !user.email) {
      setViewerRecordActive(false);
      return;
    }

    let active = true;
    const viewerEmail = user.email.trim().toLowerCase();
    const path = 'authorized_viewers';

    const checkViewer = async () => {
      try {
        let snap;
        try {
          const q = query(
            collection(db, path),
            where('email', '==', viewerEmail),
            limit(1)
          );
          snap = await getDocs(q);
        } catch (error) {
          handleFirestoreError(error, OperationType.LIST, path);
        }
        if (!active) return;
        setViewerRecordActive(snap.docs.some((d) => Boolean(d.data().isActive)));
      } catch {
        if (!active) return;
        setViewerRecordActive(false);
      }
    };

    void checkViewer();

    return () => {
      active = false;
    };
  }, [authReady, isAdmin, user]);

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
      if (force) {
        clearArchiveSyncMeta();
      }

      const run = async () => {
        setIsLoading(true);
        setDbError(null);

        try {
          let catSnap;
          try {
            const catQuery = query(
              collection(db, 'categories'),
              orderBy('name', 'asc'),
              limit(40)
            );
            catSnap = await getDocs(catQuery);
          } catch (error) {
            handleFirestoreError(error, OperationType.LIST, 'categories');
          }
          setCategories(catSnap.docs.map((d) => mapCategoryDoc(d.id, d.data())));

          let albumSnap;
          try {
            const albumQuery = isAdmin
              ? query(collection(db, 'albums'), orderBy('createdAt', 'desc'), limit(40))
              : query(
                  collection(db, 'albums'),
                  where('isPrivate', '==', false),
                  limit(40)
                );
            albumSnap = await getDocs(albumQuery);
          } catch (error) {
            handleFirestoreError(error, OperationType.LIST, 'albums');
          }
          const loadedAlbums = albumSnap.docs
            .map((d) => mapAlbumDoc(d.id, d.data()))
            .sort((a, b) => b.createdAtMs - a.createdAtMs);
          setAlbums(loadedAlbums);

          let photoSnap;
          try {
            const photoQuery = isAdmin
              ? query(
                  collection(db, 'photographs'),
                  orderBy('createdAt', 'desc'),
                  limit(60)
                )
              : query(
                  collection(db, 'photographs'),
                  where('isApproved', '==', true),
                  where('isPublished', '==', true),
                  where('albumIsPrivate', '==', false),
                  limit(60)
                );
            photoSnap = await getDocs(photoQuery);
          } catch (error) {
            handleFirestoreError(error, OperationType.LIST, 'photographs');
          }
          const loadedPhotos = photoSnap.docs
            .map((d) => mapPhotographDoc(d.id, d.data()))
            .sort((a, b) => b.createdAtMs - a.createdAtMs);
          setPhotographs(loadedPhotos);

          archiveLoadedRef.current = { loaded: true, isAdmin };
        } catch (err) {
          setDbError(formatUserFriendlyFirestoreError(err));
        } finally {
          setIsLoading(false);
          archivePromiseRef.current = null;
        }
      };

      const promise = run();
      archivePromiseRef.current = promise;
      return promise;
    },
    [authReady, isAdmin]
  );

  const ensureAdminDataLoaded = useCallback(
    async (force = false) => {
      if (!authReady || !isAdmin || !adminPortalUnlocked) return;
      if (!force && adminLoadedRef.current) return;
      if (!force && adminPromiseRef.current) return adminPromiseRef.current;

      const run = async () => {
        try {
          let reqSnap;
          try {
            const reqQuery = query(
              collection(db, 'requests'),
              orderBy('createdAt', 'desc'),
              limit(80)
            );
            reqSnap = await getDocs(reqQuery);
          } catch (error) {
            handleFirestoreError(error, OperationType.LIST, 'requests');
          }
          setRequests(reqSnap.docs.map((d) => mapRequestDoc(d.id, d.data())));

          let viewerSnap;
          try {
            const viewerQuery = query(
              collection(db, 'authorized_viewers'),
              orderBy('createdAt', 'desc'),
              limit(100)
            );
            viewerSnap = await getDocs(viewerQuery);
          } catch (error) {
            handleFirestoreError(error, OperationType.LIST, 'authorized_viewers');
          }
          setAuthorizedViewers(
            viewerSnap.docs.map((d) => mapAuthorizedViewerDoc(d.id, d.data()))
          );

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
    [authReady, isAdmin, adminPortalUnlocked]
  );

  useEffect(() => {
    if (!authReady) return;
    if (archiveLoadedRef.current.loaded && archiveLoadedRef.current.isAdmin !== isAdmin) {
      archiveLoadedRef.current = { loaded: false, isAdmin: false };
      void ensureArchiveLoaded(true);
    }
  }, [authReady, isAdmin, ensureArchiveLoaded]);

  const isAuthorizedViewer = isAdmin || viewerRecordActive;

  const retryConnection = useCallback(() => {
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
    setAdminLockRecord(null);
    adminLoadedRef.current = false;
    setRequests([]);
    setAuthorizedViewers([]);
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

    try {
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'categories', categoryId), {
          name: trimmed,
          slug,
          description: cleanDesc,
          updatedAt: serverTimestamp(),
        });

        const affectedPhotos = photographs.filter((p) => p.categoryId === categoryId);
        for (const photo of affectedPhotos) {
          batch.update(doc(db, 'photographs', photo.id), {
            title: syncedTitle,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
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

    try {
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'albums', albumId), {
          ...updatedFields,
          updatedAt: serverTimestamp(),
        });

        if (privacyChanged) {
          const affectedPhotos = photographs.filter((p) => p.albumId === albumId);
          for (const photo of affectedPhotos) {
            batch.update(doc(db, 'photographs', photo.id), {
              albumIsPrivate: updatedFields.isPrivate,
              updatedAt: serverTimestamp(),
            });
          }
        }
        await batch.commit();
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
    /^\/media\/videos\/[a-zA-Z0-9_-]+\.(mp4|webm|mov|m4v)$/.test(url) ||
    /^\/videos\/[a-zA-Z0-9_-]+\.(mp4|webm|mov|m4v)$/.test(url);

  const addPhotograph = async (
    input: NewPhotoInput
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
    const imageUrl = input.imageUrl.trim();
    if (!title || !caption || !imageUrl) {
      return { ok: false, error: 'Category, caption, and photo or video URL are required.' };
    }
    if (!isValidStoredMediaUrl(imageUrl)) {
      return {
        ok: false,
        error: 'Media must be a compressed photo upload or a valid https:// URL.',
      };
    }
    if (imageUrl.length > 450000) {
      return {
        ok: false,
        error: 'Image payload exceeds database size limit. Compress the photo or use an https:// URL.',
      };
    }

    const mediaType: MediaType = input.mediaType ?? inferMediaTypeFromUrl(imageUrl);
    const id = generateId(mediaType === 'video' ? 'vid' : 'pho');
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

    try {
      try {
        await setDoc(doc(db, 'photographs', id), {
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
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `photographs/${id}`);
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
    onProgress?: (progress: BulkUploadProgress) => void
  ): Promise<MutationResult<BulkUploadSummary>> => {
    if (!user || !isAdmin || !adminPortalUnlocked) {
      return { ok: false, error: 'Unlocked admin portal and curator sign-in required.' };
    }
    if (items.length === 0) {
      return { ok: false, error: 'Add at least one photo or media URL to the bulk queue.' };
    }

    const { yearSuffix, nextNumber } = getNextAccessionSequence();
    let seq = nextNumber;

    const succeededQueueIds: string[] = [];
    const createdPhotos: Photograph[] = [];
    const failed: { queueId: string; title: string; error: string }[] = [];
    const total = items.length;

    for (let i = 0; i < total; i += 1) {
      const item = items[i];
      const album = albums.find((a) => a.id === item.albumId);
      const category = categories.find((c) => c.id === item.categoryId);
      const displayTitle = category?.name.trim().slice(0, 160) || `Frame ${i + 1}`;
      onProgress?.({ completed: i, total, currentTitle: displayTitle });

      if (!album || !category) {
        failed.push({
          queueId: item.queueId,
          title: displayTitle,
          error: 'Select a valid category and event album.',
        });
        continue;
      }

      const caption = item.caption.trim().slice(0, 1000);
      const imageUrl = item.imageUrl.trim();

      if (!displayTitle || !caption || !imageUrl) {
        failed.push({
          queueId: item.queueId,
          title: displayTitle,
          error: 'Title, caption, and compressed photo or HTTPS URL are required.',
        });
        continue;
      }

      if (!isValidStoredMediaUrl(imageUrl)) {
        failed.push({
          queueId: item.queueId,
          title: displayTitle,
          error: 'Media must be a compressed photo upload or an https:// URL.',
        });
        continue;
      }

      if (imageUrl.length > 450000) {
        failed.push({
          queueId: item.queueId,
          title: displayTitle,
          error: 'Image payload exceeds database size limit.',
        });
        continue;
      }

      const mediaType: MediaType = item.mediaType ?? inferMediaTypeFromUrl(imageUrl);
      const id = generateId(mediaType === 'video' ? 'vid' : 'pho');
      const accessionNo = (
        item.accessionNo?.trim() ||
        `KVD-${yearSuffix}-${String(seq).padStart(3, '0')}`
      ).slice(0, 40);
      seq += 1;

      const capturedDate = (item.capturedDate.trim() || album.eventDate).slice(0, 40);
      const photographer = (item.photographer.trim() || 'KV Dahod Photography Club').slice(
        0,
        120
      );
      const cameraSpecs = item.cameraSpecs.trim().slice(0, 140);

      try {
        try {
          await setDoc(doc(db, 'photographs', id), {
            accessionNo,
            title: displayTitle,
            caption,
            albumId: album.id,
            categoryId: category.id,
            albumIsPrivate: album.isPrivate,
            imageUrl,
            mediaType,
            aspectRatio: item.aspectRatio,
            capturedDate,
            photographer,
            cameraSpecs,
            isApproved: Boolean(item.isApproved),
            isPublished: Boolean(item.isPublished),
            downloadPermitted: Boolean(item.downloadPermitted),
            createdBy: user.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, `photographs/${id}`);
        }

        const now = Date.now();
        createdPhotos.push({
          id,
          accessionNo,
          title: displayTitle,
          caption,
          albumId: album.id,
          categoryId: category.id,
          albumIsPrivate: album.isPrivate,
          imageUrl,
          mediaType,
          aspectRatio: item.aspectRatio,
          capturedDate,
          photographer,
          cameraSpecs,
          isApproved: Boolean(item.isApproved),
          isPublished: Boolean(item.isPublished),
          downloadPermitted: Boolean(item.downloadPermitted),
          createdBy: user.uid,
          createdAtMs: now,
          updatedAtMs: now,
        });
        succeededQueueIds.push(item.queueId);
      } catch (error) {
        failed.push({
          queueId: item.queueId,
          title: displayTitle,
          error: formatUserFriendlyFirestoreError(error),
        });
      }
    }

    if (createdPhotos.length > 0) {
      setPhotographs((prev) => [...createdPhotos.reverse(), ...prev]);
    }
    onProgress?.({ completed: total, total, currentTitle: '' });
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
    try {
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
      return { ok: false, error: formatUserFriendlyFirestoreError(error) };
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

  const addAuthorizedViewer = async (
    input: NewAuthorizedViewerInput
  ): Promise<MutationResult<AuthorizedViewer>> => {
    if (!user || !isAdmin || !adminPortalUnlocked) {
      return { ok: false, error: 'Unlocked admin portal and curator sign-in required.' };
    }
    const email = input.email.trim().toLowerCase().slice(0, 160);
    const name = input.name.trim().slice(0, 120);
    const role = input.role.trim().slice(0, 80) || 'Student';

    if (!email || !/^.+@.+\..+$/.test(email)) {
      return { ok: false, error: 'Provide a valid viewer Google email address.' };
    }
    if (!name) {
      return { ok: false, error: 'Viewer name is required.' };
    }
    if (authorizedViewers.some((v) => v.email.toLowerCase() === email)) {
      return { ok: false, error: 'This email is already registered as an authorized viewer.' };
    }

    const id = generateId('vwr');
    try {
      try {
        await setDoc(doc(db, 'authorized_viewers', id), {
          email,
          name,
          role,
          isActive: true,
          grantedBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `authorized_viewers/${id}`);
      }

      const now = Date.now();
      const created: AuthorizedViewer = {
        id,
        email,
        name,
        role,
        isActive: true,
        grantedBy: user.uid,
        createdAtMs: now,
        updatedAtMs: now,
      };
      setAuthorizedViewers((prev) => [created, ...prev]);
      return { ok: true, data: created };
    } catch (error) {
      return { ok: false, error: formatUserFriendlyFirestoreError(error) };
    }
  };

  const toggleAuthorizedViewerActive = async (
    viewerId: string
  ): Promise<MutationResult> => {
    if (!user || !isAdmin || !adminPortalUnlocked) {
      return { ok: false, error: 'Unlocked admin portal and curator sign-in required.' };
    }
    const existing = authorizedViewers.find((v) => v.id === viewerId);
    if (!existing) return { ok: false, error: 'Authorized viewer record not found.' };

    const nextActive = !existing.isActive;
    try {
      try {
        await updateDoc(doc(db, 'authorized_viewers', viewerId), {
          isActive: nextActive,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `authorized_viewers/${viewerId}`);
      }

      const now = Date.now();
      setAuthorizedViewers((prev) =>
        prev.map((v) =>
          v.id === viewerId ? { ...v, isActive: nextActive, updatedAtMs: now } : v
        )
      );
      return { ok: true };
    } catch (error) {
      return { ok: false, error: formatUserFriendlyFirestoreError(error) };
    }
  };

  const deleteAuthorizedViewer = async (viewerId: string): Promise<MutationResult> => {
    if (!user || !isAdmin || !adminPortalUnlocked) {
      return { ok: false, error: 'Unlocked admin portal and curator sign-in required.' };
    }
    try {
      try {
        await deleteDoc(doc(db, 'authorized_viewers', viewerId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `authorized_viewers/${viewerId}`);
      }
      setAuthorizedViewers((prev) => prev.filter((v) => v.id !== viewerId));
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
    /^\/media\/videos\/[a-zA-Z0-9_-]+\.(mp4|webm|mov|m4v)$/.test(url) ||
    /^\/videos\/[a-zA-Z0-9_-]+\.(mp4|webm|mov|m4v)$/.test(url);

  const updateCoverSettings = async (
    input: CoverSettingsInput
  ): Promise<MutationResult> => {
    if (!user || !isAdmin || !adminPortalUnlocked) {
      return { ok: false, error: 'Unlocked admin portal and curator sign-in required.' };
    }

    const eyebrow = input.eyebrow.trim().slice(0, 140);
    const headline = input.headline.trim().slice(0, 160);
    const description = input.description.trim().slice(0, 600);
    const primaryCtaLabel = input.primaryCtaLabel.trim().slice(0, 60);
    const secondaryCtaLabel = input.secondaryCtaLabel.trim().slice(0, 60);
    const mediaUrl = input.mediaUrl.trim();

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
        error: 'Cover media must be an uploaded photo, /videos/* clip, or https:// URL.',
      };
    }

    if (mediaUrl.length > 450000) {
      return {
        ok: false,
        error: 'Cover image exceeds database size limit. Compress it or use an https:// URL.',
      };
    }

    const mediaType: MediaType = input.mediaType === 'image' ? 'image' : 'video';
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

    const path = 'site_settings/cover';
    try {
      try {
        await setDoc(doc(db, 'site_settings', 'cover'), {
          ...coverData,
          updatedBy: user.uid,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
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
        isAuthorizedViewer,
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
        categories,
        albums: visibleAlbums,
        allPhotographs: photographs,
        publicPhotographs,
        requests,
        authorizedViewers,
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
        submitRequest,
        toggleRequestStatus,
        deleteRequest,
        addAuthorizedViewer,
        toggleAuthorizedViewerActive,
        deleteAuthorizedViewer,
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
