import {
  collection,
  doc,
  DocumentData,
  DocumentSnapshot,
  getDocs,
  getDocsFromCache,
  limit,
  orderBy,
  Query,
  query,
  QueryDocumentSnapshot,
  QuerySnapshot,
  serverTimestamp,
  startAfter,
  writeBatch,
} from 'firebase/firestore';
import { useEffect, useState } from 'react';
import {
  db,
  handleFirestoreError,
  OperationType,
  withFirestoreWriteTimeout,
} from '../firebase';
import {
  deleteCachedVideoBlob,
  readCachedVideoBlob,
  writeCachedVideoBlob,
} from './archiveCache';

export const INLINE_VIDEO_MAX_BYTES = 320 * 1024; // 320 KB fits directly inside a single Firestore doc
export const VIDEO_CHUNK_BINARY_SIZE = 360 * 1024; // ~480 KB base64 (< 500 KB rule limit)
export const MAX_VIDEO_CHUNKS = 2000;

export function estimateChunkedVideoWriteUnits(sizeBytes: number): number {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) return 1;
  const approxBase64Bytes = Math.ceil((sizeBytes * 4) / 3);
  const chunkCount = Math.max(1, Math.ceil(sizeBytes / VIDEO_CHUNK_BINARY_SIZE));
  return Math.max(1, Math.ceil(approxBase64Bytes / 1024) + chunkCount);
}

export type SupportedVideoMime =
  | 'video/mp4'
  | 'video/webm'
  | 'video/quicktime'
  | 'video/x-m4v';

export type SupportedVideoExt = 'mp4' | 'webm' | 'mov' | 'm4v';

export interface InspectedVideoFile {
  file: File;
  mimeType: SupportedVideoMime;
  ext: SupportedVideoExt;
  aspectRatio: '16:9' | '4:3' | '3:4';
  sizeBytes: number;
  durationSec: number;
  inlineDataUrl?: string;
}

const resolvedBlobUrlCache = new Map<string, string>();
const inFlightResolutionCache = new Map<string, Promise<string>>();

export function normalizeVideoFileType(
  file: File
): { ok: true; mimeType: SupportedVideoMime; ext: SupportedVideoExt } | { ok: false; error: string } {
  const type = file.type.toLowerCase();
  const name = file.name.toLowerCase();

  if (type === 'video/mp4' || name.endsWith('.mp4')) {
    return { ok: true, mimeType: 'video/mp4', ext: 'mp4' };
  }
  if (type === 'video/webm' || name.endsWith('.webm')) {
    return { ok: true, mimeType: 'video/webm', ext: 'webm' };
  }
  if (type === 'video/quicktime' || name.endsWith('.mov')) {
    return { ok: true, mimeType: 'video/quicktime', ext: 'mov' };
  }
  if (type === 'video/x-m4v' || type === 'video/m4v' || name.endsWith('.m4v')) {
    return { ok: true, mimeType: 'video/x-m4v', ext: 'm4v' };
  }

  return {
    ok: false,
    error: 'Unsupported video format. Please upload an MP4, WebM, MOV, or M4V video.',
  };
}

export function isVideoFileCandidate(file: File): boolean {
  if (file.type.toLowerCase().startsWith('video/')) return true;
  const name = file.name.toLowerCase();
  return (
    name.endsWith('.mp4') ||
    name.endsWith('.webm') ||
    name.endsWith('.mov') ||
    name.endsWith('.m4v')
  );
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += CHUNK) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + CHUNK)));
  }
  return btoa(parts.join(''));
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function inspectVideoFile(
  file: File
): Promise<{ ok: true; data: InspectedVideoFile } | { ok: false; error: string }> {
  const normalized = normalizeVideoFileType(file);
  if (!normalized.ok) {
    return normalized;
  }

  if (file.size <= 0) {
    return { ok: false, error: 'Selected video file is empty.' };
  }

  const totalChunksNeeded = Math.ceil(file.size / VIDEO_CHUNK_BINARY_SIZE);
  if (totalChunksNeeded > MAX_VIDEO_CHUNKS) {
    return {
      ok: false,
      error: 'Video exceeds maximum supported chunk count for browser playback.',
    };
  }

  const probe = await new Promise<{
    aspectRatio: '16:9' | '4:3' | '3:4';
    durationSec: number;
  }>((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;

    const cleanup = () => {
      URL.revokeObjectURL(objectUrl);
    };

    const timer = window.setTimeout(() => {
      cleanup();
      resolve({ aspectRatio: '16:9', durationSec: 0 });
    }, 4000);

    video.onloadedmetadata = () => {
      window.clearTimeout(timer);
      const w = video.videoWidth || 16;
      const h = video.videoHeight || 9;
      const ratio = w / h;
      let aspectRatio: '16:9' | '4:3' | '3:4' = '16:9';
      if (ratio < 0.9) aspectRatio = '3:4';
      else if (ratio <= 1.55) aspectRatio = '4:3';
      const durationSec = Number.isFinite(video.duration) ? video.duration : 0;
      cleanup();
      resolve({ aspectRatio, durationSec });
    };

    video.onerror = () => {
      window.clearTimeout(timer);
      cleanup();
      resolve({ aspectRatio: '16:9', durationSec: 0 });
    };

    video.src = objectUrl;
  });

  let inlineDataUrl: string | undefined;
  if (file.size <= INLINE_VIDEO_MAX_BYTES) {
    const buffer = await file.arrayBuffer();
    const b64 = uint8ArrayToBase64(new Uint8Array(buffer));
    const candidate = `data:${normalized.mimeType};base64,${b64}`;
    if (candidate.length <= 445000) {
      inlineDataUrl = candidate;
    }
  }

  return {
    ok: true,
    data: {
      file,
      mimeType: normalized.mimeType,
      ext: normalized.ext,
      aspectRatio: probe.aspectRatio,
      sizeBytes: file.size,
      durationSec: probe.durationSec,
      inlineDataUrl,
    },
  };
}

export function buildChunkedVideoRefUrl(
  collectionPath: 'photographs' | 'site_settings',
  docId: string,
  ext: SupportedVideoExt
): string {
  return `firestore-video://${collectionPath}/${docId}?ext=${ext}`;
}

export function isChunkedFirestoreVideoUrl(url: string): boolean {
  return url.trim().startsWith('firestore-video://');
}

export function parseChunkedFirestoreVideoUrl(url: string): {
  collectionPath: 'photographs' | 'site_settings';
  docId: string;
  ext: string;
} | null {
  const trimmed = url.trim();
  const match = trimmed.match(
    /^firestore-video:\/\/(photographs|site_settings)\/([a-zA-Z0-9_-]+)\?ext=(mp4|webm|mov|m4v)$/
  );
  if (!match) return null;
  return {
    collectionPath: match[1] as 'photographs' | 'site_settings',
    docId: match[2],
    ext: match[3],
  };
}

export async function uploadVideoChunksToFirestore(
  collectionPath: 'photographs' | 'site_settings',
  docId: string,
  file: File,
  mimeType: SupportedVideoMime,
  uid: string,
  onProgress?: (completed: number, total: number) => void,
  shouldAbort?: () => boolean
): Promise<void> {
  const totalBytes = file.size;
  const totalChunks = Math.max(1, Math.ceil(totalBytes / VIDEO_CHUNK_BINARY_SIZE));

  if (totalChunks > MAX_VIDEO_CHUNKS) {
    throw new Error('Video exceeds maximum supported chunk count.');
  }

  onProgress?.(0, totalChunks);
  // Commit 1 chunk (~480 KB) per RPC so writes complete fast without multi-megabyte batch stalls
  const BATCH_SIZE = 1;

  for (let start = 0; start < totalChunks; start += BATCH_SIZE) {
    if (shouldAbort?.()) {
      throw new Error('Upload cancelled by curator.');
    }

    const end = Math.min(totalChunks, start + BATCH_SIZE);
    const batch = writeBatch(db);
    for (let index = start; index < end; index += 1) {
      const startByte = index * VIDEO_CHUNK_BINARY_SIZE;
      const endByte = Math.min(totalBytes, (index + 1) * VIDEO_CHUNK_BINARY_SIZE);
      const sliceBuf = await file.slice(startByte, endByte).arrayBuffer();
      const slice = new Uint8Array(sliceBuf);
      const chunkId = `chunk_${String(index).padStart(4, '0')}`;
      const chunkRef = doc(db, collectionPath, docId, 'media_chunks', chunkId);
      batch.set(chunkRef, {
        index,
        totalChunks,
        mimeType,
        data: uint8ArrayToBase64(slice),
        createdBy: uid,
        createdAt: serverTimestamp(),
      });
    }
    try {
      await withFirestoreWriteTimeout(
        batch.commit(),
        30000,
        `Video chunk upload (${end}/${totalChunks})`
      );
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.CREATE,
        `${collectionPath}/${docId}/media_chunks`
      );
    }
    onProgress?.(end, totalChunks);
  }
}

export async function deleteMediaChunksFromFirestore(
  collectionPath: 'photographs' | 'site_settings',
  docId: string,
  silent = false
): Promise<void> {
  const chunksPath = `${collectionPath}/${docId}/media_chunks`;
  const PAGE_SIZE = 200;

  while (true) {
    let snap;
    try {
      snap = await getDocs(
        query(collection(db, collectionPath, docId, 'media_chunks'), limit(PAGE_SIZE))
      );
    } catch (error) {
      if (silent) return;
      handleFirestoreError(error, OperationType.LIST, chunksPath);
    }
    if (snap.empty) return;

    const batch = writeBatch(db);
    for (const chunkDoc of snap.docs) {
      batch.delete(chunkDoc.ref);
    }
    try {
      await withFirestoreWriteTimeout(batch.commit(), 15000, 'Delete video chunks');
    } catch (error) {
      if (silent) return;
      handleFirestoreError(error, OperationType.DELETE, chunksPath);
    }

    if (snap.docs.length < PAGE_SIZE) {
      return;
    }
  }
}

export function peekResolvedMediaUrl(url: string): string | undefined {
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  return resolvedBlobUrlCache.get(trimmed);
}

export function invalidateResolvedMediaUrl(url: string): void {
  const trimmed = url.trim();
  const cached = resolvedBlobUrlCache.get(trimmed);
  if (cached) {
    URL.revokeObjectURL(cached);
    resolvedBlobUrlCache.delete(trimmed);
  }
  inFlightResolutionCache.delete(trimmed);
  if (trimmed) {
    void deleteCachedVideoBlob(trimmed);
  }
}

export async function resolveMediaUrl(url: string): Promise<string> {
  const trimmed = url.trim();
  if (!trimmed || !isChunkedFirestoreVideoUrl(trimmed)) {
    return trimmed;
  }

  const cached = resolvedBlobUrlCache.get(trimmed);
  if (cached) {
    return cached;
  }

  const inFlight = inFlightResolutionCache.get(trimmed);
  if (inFlight) {
    return inFlight;
  }

  const parsed = parseChunkedFirestoreVideoUrl(trimmed);
  if (!parsed) {
    throw new Error('Invalid Firestore video reference.');
  }

  const promise = (async () => {
    const persistedBlob = await readCachedVideoBlob(trimmed);
    if (persistedBlob) {
      const objectUrl = URL.createObjectURL(persistedBlob);
      resolvedBlobUrlCache.set(trimmed, objectUrl);
      return objectUrl;
    }

    const chunksPath = `${parsed.collectionPath}/${parsed.docId}/media_chunks`;
    const PAGE_SIZE = 200;
    const chunkDocs: QueryDocumentSnapshot<DocumentData>[] = [];
    let cursor: DocumentSnapshot<DocumentData> | null = null;

    while (true) {
      let snap: QuerySnapshot<DocumentData>;
      const q: Query<DocumentData> = cursor
        ? query(
            collection(db, parsed.collectionPath, parsed.docId, 'media_chunks'),
            orderBy('index', 'asc'),
            startAfter(cursor),
            limit(PAGE_SIZE)
          )
        : query(
            collection(db, parsed.collectionPath, parsed.docId, 'media_chunks'),
            orderBy('index', 'asc'),
            limit(PAGE_SIZE)
          );
      try {
        snap = await getDocs(q);
      } catch (error) {
        try {
          const cachedSnap = await getDocsFromCache(q);
          if (!cachedSnap.empty) {
            snap = cachedSnap;
          } else {
            handleFirestoreError(error, OperationType.LIST, chunksPath);
          }
        } catch {
          handleFirestoreError(error, OperationType.LIST, chunksPath);
        }
      }

      chunkDocs.push(...snap.docs);
      if (snap.docs.length < PAGE_SIZE) {
        break;
      }
      cursor = snap.docs[snap.docs.length - 1];
    }

    if (chunkDocs.length === 0) {
      throw new Error('Uploaded video chunks were not found.');
    }

    const sortedDocs = [...chunkDocs].sort(
      (a, b) => Number(a.data().index ?? 0) - Number(b.data().index ?? 0)
    );
    const mimeType = String(sortedDocs[0].data().mimeType ?? 'video/mp4');
    const byteArrays: BlobPart[] = sortedDocs.map((d) =>
      base64ToUint8Array(String(d.data().data ?? '')) as BlobPart
    );
    const blob = new Blob(byteArrays, { type: mimeType });
    void writeCachedVideoBlob(trimmed, blob);
    const objectUrl = URL.createObjectURL(blob);
    resolvedBlobUrlCache.set(trimmed, objectUrl);
    return objectUrl;
  })();

  inFlightResolutionCache.set(trimmed, promise);
  try {
    return await promise;
  } finally {
    inFlightResolutionCache.delete(trimmed);
  }
}

export function useResolvedMediaUrl(url: string): {
  resolvedUrl: string;
  resolving: boolean;
  error: boolean;
} {
  const trimmed = url.trim();
  const needsResolution = isChunkedFirestoreVideoUrl(trimmed);
  const cached = needsResolution ? resolvedBlobUrlCache.get(trimmed) : trimmed;

  const [resolvedUrl, setResolvedUrl] = useState<string>(cached ?? '');
  const [resolving, setResolving] = useState<boolean>(needsResolution && !cached);
  const [error, setError] = useState<boolean>(false);

  useEffect(() => {
    if (!trimmed) {
      setResolvedUrl('');
      setResolving(false);
      setError(false);
      return;
    }

    if (!needsResolution) {
      setResolvedUrl(trimmed);
      setResolving(false);
      setError(false);
      return;
    }

    const immediate = resolvedBlobUrlCache.get(trimmed);
    if (immediate) {
      setResolvedUrl(immediate);
      setResolving(false);
      setError(false);
      return;
    }

    let active = true;
    setResolving(true);
    setError(false);

    void resolveMediaUrl(trimmed)
      .then((out) => {
        if (!active) return;
        setResolvedUrl(out);
        setResolving(false);
      })
      .catch(() => {
        if (!active) return;
        setError(true);
        setResolving(false);
      });

    return () => {
      active = false;
    };
  }, [trimmed, needsResolution]);

  return { resolvedUrl, resolving, error };
}
