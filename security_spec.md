# Security Specification (`MyNotify — Lionparcel Jogjakarta`)

## 1. Data Invariants
1. Every subcollection document under `/workspaces/{workspaceId}` requires the parent workspace document to exist (`Master Gate`).
2. Every document ID path variable must match `^[a-zA-Z0-9_\-]+$` with length `1..128` (`Path Variable Hardening`).
3. Every write requires an authenticated user with a verified email (`request.auth != null && request.auth.token.email_verified == true`).
4. Author/owner identity fields (`ownerId`, `authorId`) MUST strictly match `request.auth.uid` on `create` and remain immutable on `update`.
5. Server timestamps (`createdAt`, `updatedAt`) MUST strictly equal `request.time`.
6. PII (`email`, `phone`, `workId`) lives exclusively in `/workspaces/{workspaceId}/member_private/{memberId}` and is readable only by its owner or a verified admin.
7. List queries are strictly constrained to documents matching the caller's ownership or verified workspace membership — never delegated to client-side filtering.
8. Non-admin users cannot grant themselves admin privileges via `/admins/{adminId}` or change immutable identity fields.

## 2. The "Dirty Dozen" Attack Payloads
1. **Unauthenticated Write** — Create `/workspaces/lionparcel_jogja/channels/ch_x` without auth -> `PERMISSION_DENIED`.
2. **Unverified Admin Email Spoof** — Read `/member_private/other` with `email: 'agungsamudroo@gmail.com'` and `email_verified: false` -> `PERMISSION_DENIED`.
3. **Owner Identity Spoofing** — Create `/channels/ch_spoof` with `ownerId: 'victim_uid'` != `request.auth.uid` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection (Create)** — Create `/messages/m1` with extra ghost field `{ isVerified: true }` -> `PERMISSION_DENIED`.
5. **Shadow Field Injection (Update)** — Update `/messages/m1` modifying `authorId` alongside `text` -> `PERMISSION_DENIED`.
6. **Self-Assigned Admin Escalation** — Write `/admins/{myUid}` with `{ enabled: true }` -> `PERMISSION_DENIED`.
7. **ID Poisoning** — Create `/channels/<150-char-invalid-id$!>` -> `PERMISSION_DENIED`.
8. **String Size Exhaustion** — Create `/messages/m2` with `text` length > 4000 -> `PERMISSION_DENIED`.
9. **Client Timestamp Forgery** — Create `/messages/m3` with `createdAt` != `request.time` -> `PERMISSION_DENIED`.
10. **PII Cross-User Read** — Read `/workspaces/lionparcel_jogja/member_private/other_uid` as non-owner non-admin -> `PERMISSION_DENIED`.
11. **Unbounded Array Poisoning** — Create `/schedules/s1` with `headers` length > 25 -> `PERMISSION_DENIED`.
12. **Orphaned Subcollection Write** — Create `/workspaces/nonexistent/channels/ch_1` when parent workspace does not exist -> `PERMISSION_DENIED`.
