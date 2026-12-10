# Firestore Security Specification — KV DAHOD Beyond the Posts

## Access Control & RBAC Model
- **Default-Deny**: Global `match /{document=**} { allow read, write: if false; }`.
- **Curators / Administrators (`isAdmin()`)**: Authenticated, email-verified Google users matching bootstrapped curator emails or existing `/admins/{uid}` documents. All curation, category/album/photograph mutations, bulk deletes, cover settings, and request triage require `isAdmin()`.
- **Public Visitors**: Unauthenticated visitors may browse categories, non-private albums, and approved+published non-private photographs/video chunks without signing in, submit validated correction/removal requests, and increment the anonymous `archive_opens` counter by `+1` per session.

## Collections
- `/test/connection`: Public `get` only for connectivity checks.
- `/categories/{categoryId}`: Public `get`/`list`; admin-only `create`/`update`/`delete` with strict schema & timestamp validation.
- `/albums/{albumId}`: Public `get`/`list` strictly when `isPrivate == false`; private albums and all mutations restricted to `isAdmin()`.
- `/photographs/{photoId}` (+ `/media_chunks/{chunkId}`): Public `get`/`list` strictly when `isApproved == true && isPublished == true && albumIsPrivate == false`; mutations restricted to `isAdmin()` (or validated unapproved pending submissions).
- `/requests/{requestId}`: Public validated `create` (`status == 'open'`); `get`/`list`/`update`/`delete` strictly `isAdmin()` (PII isolation).
- `/admins/{adminId}`: Self `get` (`request.auth.uid == adminId`) or `isAdmin()`; admin-only `create`/`delete`, `update` denied.
- `/authorized_viewers/{viewerId}`: Admin-only read/write legacy registry.
- `/site_settings/{settingId}` (+ `/media_chunks/{chunkId}`): `cover` is public `get`; `admin_lock` is `isAdmin()` only; `list` denied; all writes strictly `isAdmin()`.
- `/site_metrics/{metricId}` (`metricId == 'archive_opens'`):
  - `get`: Allowed for `metricId == 'archive_opens'`.
  - `list`: Denied (`false`).
  - `create`: Allowed strictly for `metricId == 'archive_opens'` with `openCount == 1` and `updatedAt == request.time`, containing only `['openCount', 'updatedAt']`.
  - `update`: Allowed strictly for `metricId == 'archive_opens'` with `incoming().openCount == existing().openCount + 1`, `incoming().updatedAt == request.time`, and `affectedKeys().hasOnly(['openCount', 'updatedAt'])`.
  - `delete`: Denied (`false`).
