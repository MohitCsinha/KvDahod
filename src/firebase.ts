import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, User } from 'firebase/auth';
import {
  doc,
  Firestore,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
let firestoreDb: Firestore;
try {
  firestoreDb = initializeFirestore(
    app,
    {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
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

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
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
