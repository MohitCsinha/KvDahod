import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, User } from 'firebase/auth';
import {
  doc,
  Firestore,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
let firestoreDb: Firestore;
try {
  firestoreDb = initializeFirestore(
    app,
    {
      localCache: memoryLocalCache(),
    },
    firebaseConfig.firestoreDatabaseId
  );
} catch {
  firestoreDb = getFirestore(app, firebaseConfig.firestoreDatabaseId);
}
export const db = firestoreDb;
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const FIREBASE_CONSOLE_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data`;
export const FIRESTORE_UPGRADE_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data?openUpgradeDialog=true`;

export const BOOTSTRAPPED_ADMIN_EMAIL = 'thebackendlegend@gmail.com';
export const AUTHORIZED_ADMIN_EMAILS = [
  'thebackendlegend@gmail.com',
  'mohitkumarktr128@gmail.com',
] as const;

export interface AuthUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
}

export function mapFirebaseUser(user: User | null): AuthUser | null {
  if (!user) return null;
  return {
    uid: user.uid,
    email: user.email ?? null,
    emailVerified: Boolean(user.emailVerified),
  };
}

export function isAuthorizedAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return (AUTHORIZED_ADMIN_EMAILS as readonly string[]).includes(normalized);
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function buildFirestoreErrorInfo(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  return {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) ?? [],
    },
    operationType,
    path,
  };
}

const WRITE_QUOTA_BACKOFF_STORAGE_KEY = 'kvd_firestore_write_quota_pt_day_v1';

function getCurrentPacificDateKey(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Los_Angeles',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function markWriteQuotaExceeded(): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(
      WRITE_QUOTA_BACKOFF_STORAGE_KEY,
      getCurrentPacificDateKey()
    );
  } catch {
    // Ignore storage errors
  }
}

export function isWriteQuotaBackedOffToday(): boolean {
  try {
    if (typeof window === 'undefined') return false;
    return (
      window.localStorage.getItem(WRITE_QUOTA_BACKOFF_STORAGE_KEY) ===
      getCurrentPacificDateKey()
    );
  } catch {
    return false;
  }
}

export function clearWriteQuotaBackoff(): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.removeItem(WRITE_QUOTA_BACKOFF_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export async function commitArchiveOpenIncrement(
  docExists: boolean
): Promise<{ ok: true; openCount?: number } | { ok: false; quotaExceeded: boolean }> {
  const docName = `projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/site_metrics/archive_opens`;
  const url = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents:commit?key=${encodeURIComponent(firebaseConfig.apiKey)}`;

  const writes = docExists
    ? [
        {
          transform: {
            document: docName,
            fieldTransforms: [
              { fieldPath: 'openCount', increment: { integerValue: '1' } },
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          },
          currentDocument: { exists: true },
        },
      ]
    : [
        {
          update: {
            name: docName,
            fields: {
              openCount: { integerValue: '1' },
            },
          },
          updateTransforms: [
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
          currentDocument: { exists: false },
        },
      ];

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ writes }),
    });

    if (response.status === 429) {
      markWriteQuotaExceeded();
      return { ok: false, quotaExceeded: true };
    }

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      if (
        text.toLowerCase().includes('resource_exhausted') ||
        text.toLowerCase().includes('quota')
      ) {
        markWriteQuotaExceeded();
        return { ok: false, quotaExceeded: true };
      }
      return { ok: false, quotaExceeded: false };
    }

    const body = (await response.json().catch(() => null)) as {
      writeResults?: { transformResults?: { integerValue?: string }[] }[];
    } | null;
    const rawCount = body?.writeResults?.[0]?.transformResults?.[0]?.integerValue;
    const parsedCount = rawCount ? Math.floor(Number(rawCount)) : docExists ? undefined : 1;
    return {
      ok: true,
      openCount:
        typeof parsedCount === 'number' && Number.isFinite(parsedCount) && parsedCount >= 1
          ? parsedCount
          : undefined,
    };
  } catch {
    return { ok: false, quotaExceeded: false };
  }
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const isWriteOp =
    operationType === OperationType.CREATE ||
    operationType === OperationType.UPDATE ||
    operationType === OperationType.DELETE ||
    operationType === OperationType.WRITE;
  if (isWriteOp && (isQuotaExceededError(error) || isWriteTimeoutError(error))) {
    markWriteQuotaExceeded();
  }
  if (isQuotaExceededError(error) || isWriteTimeoutError(error)) {
    throw new Error(formatUserFriendlyFirestoreError(error));
  }
  const errInfo = buildFirestoreErrorInfo(error, operationType, path);
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function extractRawErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  if (raw.startsWith('{') && raw.endsWith('}')) {
    try {
      const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
      if (typeof parsed.error === 'string' && parsed.error) {
        return parsed.error;
      }
    } catch {
      // Fall through to raw message
    }
  }
  return raw;
}

export function isQuotaExceededError(error: unknown): boolean {
  const lower = extractRawErrorMessage(error).toLowerCase();
  return (
    lower.includes('quota exceeded') ||
    lower.includes('resource-exhausted') ||
    lower.includes('free daily') ||
    lower.includes('daily free-tier quota exceeded')
  );
}

export function isWriteTimeoutError(error: unknown): boolean {
  const lower = extractRawErrorMessage(error).toLowerCase();
  return (
    lower.includes('timed out after') ||
    lower.includes('write quota is full') ||
    lower.includes('write stalled')
  );
}

export function formatUserFriendlyFirestoreError(
  error: unknown,
  scope: 'public' | 'admin' = 'admin'
): string {
  const message = extractRawErrorMessage(error);
  const lower = message.toLowerCase();

  if (isQuotaExceededError(error)) {
    if (scope === 'public') {
      return 'Live archive synchronization is temporarily paused while daily database limits reset. Previously saved photographs remain viewable, or try again later.';
    }
    return `Firestore daily free-tier quota exceeded (40k write units / 50k read units per day). Quota resets at midnight Pacific. View details or upgrade at ${FIRESTORE_UPGRADE_URL}`;
  }
  if (isWriteTimeoutError(error)) {
    if (scope === 'public') {
      return 'Live archive synchronization timed out. Please try again in a moment.';
    }
    return `${message} Note: Uploading large direct videos consumes ~1,370 write units per MB of the 40,000 daily free-tier Firestore write limit (resets at midnight Pacific). Use HTTPS video URLs for large clips or upgrade at ${FIRESTORE_UPGRADE_URL}`;
  }
  if (lower.includes('the client is offline') || lower.includes('unavailable')) {
    return 'Unable to reach the archive database right now. Please check your internet connection and try again.';
  }
  if (lower.includes('missing or insufficient permissions') || lower.includes('permission-denied')) {
    if (scope === 'public') {
      return 'This archive collection is currently unavailable or restricted.';
    }
    return 'Permission denied by archive security rules. Sign in with an authorized curator account or verify your input.';
  }
  if (lower.includes('api-key-not-valid')) {
    return 'Firebase configuration could not be validated. Refresh the page or inspect firebase-applet-config.json.';
  }
  return message || 'A database error occurred while accessing the archive.';
}

export async function withFirestoreWriteTimeout<T>(
  promise: Promise<T>,
  timeoutMs = 15000,
  actionLabel = 'Database save'
): Promise<T> {
  let timer: number | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => {
      reject(
        new Error(
          `${actionLabel} timed out after ${Math.round(timeoutMs / 1000)}s. If your daily Firestore write quota is full or your connection stalled, wait for quota reset at midnight Pacific and try again.`
        )
      );
    }, timeoutMs);
  });

  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer !== undefined) {
      window.clearTimeout(timer);
    }
  }
}

export async function testConnection(): Promise<{ ok: boolean; error?: string }> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return { ok: true };
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return {
        ok: false,
        error: 'The archive database is currently offline or unreachable.',
      };
    }
    return { ok: true };
  }
}
