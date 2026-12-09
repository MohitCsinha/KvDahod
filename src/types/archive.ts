export type PageRoute = 'home' | 'gallery' | 'albums' | 'about' | 'contact' | 'admin';

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  createdBy: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface Album {
  id: string;
  title: string;
  slug: string;
  categoryId: string;
  eventDate: string;
  location: string;
  description: string;
  curatorialNote: string;
  coverPhotoId: string;
  isPrivate: boolean;
  createdBy: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export type MediaType = 'image' | 'video';

export interface Photograph {
  id: string;
  accessionNo: string;
  title: string;
  caption: string;
  albumId: string;
  categoryId: string;
  albumIsPrivate: boolean;
  imageUrl: string;
  mediaType?: MediaType;
  aspectRatio: '16:9' | '4:3' | '3:4';
  capturedDate: string;
  photographer: string;
  cameraSpecs: string;
  isApproved: boolean;
  isPublished: boolean;
  downloadPermitted: boolean;
  createdBy: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export function inferMediaTypeFromUrl(url: string): MediaType {
  const lower = url.trim().toLowerCase();
  if (lower.startsWith('data:video/') || lower.startsWith('firestore-video://')) {
    return 'video';
  }
  const clean = lower.split('?')[0].split('#')[0];
  if (
    clean.startsWith('/media/videos/') ||
    clean.startsWith('/videos/') ||
    clean.endsWith('.mp4') ||
    clean.endsWith('.webm') ||
    clean.endsWith('.mov') ||
    clean.endsWith('.m4v')
  ) {
    return 'video';
  }
  return 'image';
}

export function isVideoMedia(item: { mediaType?: MediaType; imageUrl?: string }): boolean {
  if (item.mediaType === 'video') return true;
  if (item.mediaType === 'image') return false;
  return item.imageUrl ? inferMediaTypeFromUrl(item.imageUrl) === 'video' : false;
}

export type RequestType = 'removal' | 'correction' | 'download_permission' | 'general';

export interface CorrectionRequest {
  id: string;
  referenceCode: string;
  photoId: string;
  accessionNo: string;
  photoTitle: string;
  requesterName: string;
  requesterRole: string;
  contactEmail: string;
  requestType: RequestType;
  details: string;
  status: 'open' | 'resolved';
  submittedAt: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface AuthorizedViewer {
  id: string;
  email: string;
  name: string;
  role: string;
  isActive: boolean;
  grantedBy: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export type CoverVideoMode = 'scroll' | 'loop';

export interface CoverPageSettings {
  eyebrow: string;
  headline: string;
  description: string;
  primaryCtaLabel: string;
  secondaryCtaLabel: string;
  mediaType: MediaType;
  mediaUrl: string;
  videoMode: CoverVideoMode;
  updatedBy: string;
  updatedAtMs: number;
}

export const DEFAULT_COVER_SETTINGS: CoverPageSettings = {
  eyebrow: 'KENDRIYA VIDYALAYA DAHOD · DIGITAL PHOTOGRAPHY ARCHIVE',
  headline: 'KV DAHOD — BEYOND THE POSTS',
  description:
    'A quiet, permanent home for school photographs that never made it to social feeds—preserving unscripted assemblies, backstage rehearsals, and shared campus memories.',
  primaryCtaLabel: 'EXPLORE THE GALLERY',
  secondaryCtaLabel: 'BROWSE ALBUMS',
  mediaType: 'video',
  mediaUrl: '/videos/school-frame-by-frame.mp4',
  videoMode: 'scroll',
  updatedBy: '',
  updatedAtMs: 0,
};


