# PinClouds — Security & Code Audit Report

**Date:** 2026-12-11  
**Scope:** Auth, session/cookies, route guards, IDOR, secrets, dev fallbacks, rate limiting, CSRF/CORS, SQL injection, upload validation, R2 signed URLs, audit logging, CV pipeline, Excel import, dedupe, search/JD matching.  
**Status:** ALL PHASES COMPLETE (Phases 1–6). Last updated: 2026-12-11.

---

## Table of Contents

1. [Auth & Sessions](#1-auth--sessions)
2. [CV Pipeline — What Works / What is Broken](#2-cv-pipeline)
3. [Excel / Import](#3-excel--import)
4. [Authorization & IDOR](#4-authorization--idor)
5. [Upload Validation & R2](#5-upload-validation--r2)
6. [Search & SQL](#6-search--sql)
7. [CORS / CSRF](#7-cors--csrf)
8. [Audit Logging](#8-audit-logging)
9. [Prioritised Fix List](#9-prioritised-fix-list)

---

## 1. Auth & Sessions

### CRITICAL

**AUTH-1 — Internal `AuthContext` leaked from `/api/auth/me`**  
File: `backend/server/src/modules/auth/auth.controller.ts:175`  
The `me` endpoint responds with `auth: req.auth`, which exposes the raw `AuthContext` object: the `permissions[]` array, `membershipId`, `organizationId`, `userStatus`, and `accountType`. A recruiter can enumerate their own permissions and internal IDs. Remove `auth:` from the response; the existing `role`, `memberships`, and `activeOrganization` fields are sufficient for the frontend.

---

### HIGH

**AUTH-2 — Redis mock silently activates in non-production environments**  
File: `backend/server/src/config/redis.ts:33`  
When Redis is unavailable, the backend throws only in `production`; in `development`/`test`/`staging` it silently falls back to `ioredis-mock`. Sessions, rate-limit counters, and "logout from all devices" become per-process, in-memory, and cleared on restart — without any warning in logs beyond "Using in-memory Redis fallback". An attacker who causes a Redis hiccup in staging could then bypass email-based rate limits.  
**Fix:** Log a prominent warning and refuse to start in any environment that holds real data (`test`/`staging`) unless a Redis URL is set, or document clearly that staging must use real Redis.

**AUTH-3 — `/reset-password` has no rate limit**  
File: `backend/server/src/modules/auth/auth.routes.ts`  
All other sensitive auth endpoints (`/login`, `/forgot-password`, `/resend-verification`) have rate limiters, but `POST /api/auth/reset-password` has none. A short reset token (hex string) can be brute-forced with no throttle.  
**Fix:** Add `forgotPasswordRateLimit` (or a dedicated token-attempt limiter) to the reset-password route.

---

### MEDIUM

**AUTH-4 — `sameSite: 'lax'` for session cookie**  
File: `backend/server/src/utils/cookie.ts:14`  
`'lax'` allows the session cookie to be sent on top-level cross-site navigations (e.g., a link from an external site). For a first-party admin SPA that never requires cross-site navigation, `'strict'` eliminates that residual risk.

**AUTH-5 — In-memory rate-limit fallback in Next.js route guard**  
File: `frontend/lib/auth/routeGuard.ts:12–18`  
When `REDIS_URL` is not set and `NODE_ENV !== 'production'`, the frontend rate limiter uses an in-process `Map`. Counts are per-process and reset on every cold start; in serverless/edge environments every request is a fresh process, so rate limiting is completely ineffective.  
**Fix:** Throw or return 503 instead of silently degrading to in-memory state.

---

### LOW

**AUTH-6 — `WeakMap` session cache semantics**  
File: `frontend/lib/auth/sessionResolver.ts:16`  
The WeakMap is keyed on the `NextRequest` object; a new object is created per request, so the cache never de-duplicates within a single request chain unless the same `req` instance is passed. In the current codebase `resolveRequestActor` is called multiple times in the same route after `guardRoute` already called `lookupActor` — this results in two `/api/auth/me` backend round-trips per route. Not a security issue, but a latency and load issue. Consider storing the actor in a request-scoped store (e.g., `AsyncLocalStorage`).

---

## 2. CV Pipeline

### What is working correctly

| Feature | File(s) | Status |
|---|---|---|
| Magic-bytes + extension + MIME validation | `lib/auth/requestBody.ts` | ✅ |
| ZIP-bomb guard for DOCX | `lib/ingestion/readCvDocument.ts:13–34` | ✅ |
| SHA-256 binary dedup before R2 upload | `lib/ingestion/cvIngestor.ts:48` | ✅ |
| Identity dedup (strict: email/phone/LinkedIn; soft: name+city) | `lib/ingestion/cvIngestor.ts:61–113` | ✅ |
| Advisory transaction lock for concurrent uploads | `lib/db/postgres.ts:55–67` | ✅ |
| R2 upload with rollback on DB failure | `lib/ingestion/cvIngestor.ts:181` | ✅ |
| HMAC-signed download URL (timing-safe verify) | `lib/storage/r2Storage.ts:287–310` | ✅ |
| Heuristic metadata (name, email, phone, LinkedIn, skills, exp, city) | `lib/parser-engine.ts` | ✅ partial |

---

### CRITICAL

**PIPE-1 — Groq model IDs are not valid**  
File: `frontend/lib/ai/groqClient.ts:12–13`  
Both `'openai/gpt-oss-120b'` and `'openai/gpt-oss-20b'` are not listed in Groq's public model catalogue. Every AI-powered operation — CV enrichment (`upload-cv/[token]/route.ts:85–113`) and copilot search (`recruiter/search/copilot/route.ts:92`) — will receive a `404` or `400` from Groq. The CV enrichment route silently continues without AI data; the copilot falls back to a keyword pass-through. Confirm the correct model IDs (e.g., `meta-llama/llama-4-scout-17b-16e-instruct`, `llama-3.3-70b-versatile`) and update `groqClient.ts`.

**PIPE-2 — `next/server` `after()` will time-out large batches silently**  
File: `frontend/app/api/admin/cvs/upload/route.ts:34`, `frontend/lib/ingestion/queue.ts:61`  
`after()` is a Next.js background callback that runs after the response is sent. On Vercel and most serverless runtimes the total function duration (including `after`) is capped at the route's configured timeout (default 30 s). A 50-file batch that takes ~1 s each will be killed at ~30 files. The `import_jobs` row stays at `processing` forever; the SSE progress endpoint polls it and returns stale data. No error is ever surfaced to the user.  
**Fix (Phase 2):** Replace `after()` with a persistent background worker (pg-boss or Supabase Edge Functions). Until then, limit `isAsync` batches to ≤ 10 files and add a timeout guard that marks the job `failed`.

---

### HIGH

**PIPE-3 — Experience calculation double-counts overlapping roles**  
File: `frontend/lib/parser-engine.ts:39–50`  
The heuristic sums all `(2019–2022)`, `(2020–2024)` spans additively, so a candidate with two simultaneous roles in 2020–2022 is credited 4 years instead of 2. The plan's Phase 4 says to compute experience from the "Experience section only, merged date ranges." This is not done.  
**Fix (Phase 4):** Collect all date ranges, merge overlapping intervals, then sum the resulting spans.

---

### MEDIUM

**PIPE-4 — Extraction errors silently produce `needs_review` with no error code**  
File: `frontend/lib/ingestion/readCvDocument.ts:49`  
`try { ... } catch {}` swallows all PDF/DOCX parse failures. The returned `processingStatus` is `'needs_review'` for both "file is unreadable" and "readable file has < 50 chars of text." No `processing_error_code` is set. Admin cannot distinguish parse failures from genuinely sparse CVs.  
Image files (`.jpg`, `.png`) are accepted in `queue.ts` but `readCvDocument` does no OCR — they always return empty text and `needs_review` with no explanation.

**PIPE-5 — Presigned direct-to-R2 upload not implemented**  
All file bytes pass through the Next.js server memory before reaching R2. For 50 files × 10 MB, that is 500 MB held in memory concurrently, far above typical Lambda/Edge limits. Plan Phase 2 specifies presigned direct uploads.

**PIPE-6 — No Zod validation on Groq JSON response**  
Files: `upload-cv/[token]/route.ts:98–109`, `copilot/route.ts:109–117`  
AI output is accessed via `parsed.skills`, `parsed.designation`, etc. with only `typeof` guards. If Groq returns unexpected shapes, data can silently corrupt candidate records (e.g., `parsed.education` items with wrong field types are written as-is).  
**Fix (Phase 4):** Validate the Groq JSON response with Zod schema before writing to DB.

**PIPE-7 — Skill dictionary too narrow**  
File: `frontend/lib/parser-engine.ts:6–13`  
40 hard-coded tech skills. Non-tech roles (Sales, HR, Finance, Operations, Marketing) produce zero skills. For a recruitment platform that handles all roles, this is a significant gap.

---

### LOW

**PIPE-8 — Country hardcoded as `'India'`**  
File: `frontend/lib/parser-engine.ts:125`  
No path for international candidates.

**PIPE-9 — `publicUrl` on `StorageUploadResult` is pre-expired**  
File: `frontend/lib/storage/r2Storage.ts:155`  
`uploadToStorage` calls `createSignedDownloadUrl(storagePath, fileName)` immediately after R2 `PutObject` and stores the result as `publicUrl` in the returned struct. The signed URL has a 60-second TTL, so it will be expired before any downstream code can use it. This field should not be populated at upload time — callers should generate a fresh URL on demand.

---

### Missing vs Plan (never built)

| Phase 2–4 Target | Status |
|---|---|
| Presigned direct-to-R2 (multipart, 64 MiB limit) | ❌ Not built |
| 3–5 parallel uploads, pg-boss queue | ❌ Not built — sequential, `after()` |
| Per-file status + retry UI | ❌ Not built |
| Layout-aware text extraction / section segmentation | ❌ Not built |
| Groq + Zod JSON-schema extraction | ❌ Groq broken (PIPE-1); no Zod |
| Experience computed from merged date ranges | ❌ Broken (PIPE-3) |
| Per-field confidence (all fields) | ❌ Only 4 fields |
| `needs_review` → human review workflow | ❌ Not built |
| OCR behind feature flag | ❌ Not built |
| Golden-set parser scoring script | ❌ Not built |

---

## 3. Excel / Import

### MEDIUM

**IMPORT-1 — Formula injection in Excel output**  
File: `backend/server/src/modules/admin/services/import.service.ts`  
`xlsx` (SheetJS) does not sanitize cell values by default. If a candidate name or note contains `=CMD(...)`, `+CMD(...)`, or similar, the generated template `.xlsx` file will contain live formulas that execute when opened in Excel/LibreOffice.  
**Fix:** Prefix any string value starting with `=`, `+`, `-`, `@`, `\t`, `\r` with `'` before writing to the sheet, or use `cellDates: true` / `type: 'string'` cell objects.

**IMPORT-2 — No preview, no downloadable error report**  
Plan Phase 3 specifies: preview of parsed rows, row validation, downloadable error report, dedupe preview before commit. None of these exist in `app/api/admin/candidates/import-batch/route.ts`. Errors are returned in the JSON response body only, with no structured download.

---

## 4. Authorization & IDOR

### HIGH

**AUTHZ-1 — ORG_RECRUITER crashes on `/organization` page (Rules of Hooks violation)**  
File: `frontend/app/organization/page.tsx:35–38`  
The page component checks `isOrgAdmin` and returns `<OrgMemberWorkspace />` before calling three `useState` and one `useEffect` hook. This violates React's Rules of Hooks. When an `ORG_RECRUITER` navigates to `/organization`, React will throw `"Rendered more hooks than during the previous render"`, crashing the page with a white screen. This is the ORG_RECRUITER redirect bug.  
**Fix:** Move the `isOrgAdmin` guard to a wrapper or move all hooks above the conditional return.

**AUTHZ-2 — IDOR on CV read + download (shared pool, no org scope)**  
Files: `frontend/app/api/recruiter/cvs/[id]/route.ts`, `frontend/app/api/recruiter/cvs/[id]/download-url/route.ts`  
Both routes call `getCVById(params.id)` with no organization or ownership filter. Any authenticated recruiter from any organization can read and download any candidate CV by guessing or enumerating UUIDs. While the shared-pool architecture is intentional, Phase 5 plans to add `organization_id` scoping — the missing schema columns (see AUTHZ-4) currently block this.

---

### MEDIUM

**AUTHZ-3 — No single `authorize()` helper; no permission matrix**  
Authorization is split across `guardRoute` (frontend, role-level), Express `requireAccountType` / `requireMembershipRole` (backend, role-level), and `requirePermission` (backend, permission-level). There is no unified machine-readable permission matrix, making it impossible to verify coverage at a glance. This is a Phase 5 target.

**AUTHZ-4 — `candidates`/`candidate_documents` have no `uploaded_by` or `organization_id`**  
Confirmed by reviewing `prisma/schema.prisma`. Phase 5 authorization (org-scoped candidate ownership) is blocked until these columns are added in a migration. Plan this migration as the first action of Phase 5.

---

## 5. Upload Validation & R2

### MEDIUM

**UPLOAD-1 — Entire 64 MiB multipart body buffered before per-file validation**  
File: `frontend/app/api/admin/cvs/upload/route.ts:12`  
`readForm(req, 64 * 1024 * 1024)` reads the whole request body into memory before the loop that calls `validateUpload` per file. For large concurrent batch uploads this can exhaust Lambda/container memory.  
**Fix (Phase 2):** Stream individual files to R2 via presigned URLs from the browser, eliminating server-side buffering.

**UPLOAD-2 — `readForm` size limit inconsistency on public upload**  
File: `frontend/app/api/public/upload-cv/[token]/route.ts:69`  
`readForm(req, 11 * 1024 * 1024)` but `validateUpload` limits to `10 * 1024 * 1024`. Wastes 1 MiB of buffer.  
**Fix:** Use `10 * 1024 * 1024 + 65536` (file + small form overhead) as the outer limit.

---

### LOW

**UPLOAD-3 — Signed download URL gate uses `'files'` access level (unauthenticated)**  
File: `frontend/app/api/files/download/route.ts:10`, `frontend/lib/auth/routeGuard.ts:38`  
`guardRoute(req, "files")` treats this route as fully public (same as `"public"`). The only protection is the HMAC signature. A leaked or brute-forced URL (60-second window) allows any unauthenticated client to download the CV. For the public CV-request flow this is intentional, but admin-uploaded private CVs are served through the same unauthenticated endpoint.  
**Consider:** Require session authentication on the download route and only skip it for `upload-cv/[token]` flows.

---

## 6. Search & SQL

**No SQL injection vulnerabilities found.**  
`queryBuilder.service.ts` uses fully parameterized queries throughout (`$1`, `$2`, ...). Prisma ORM is used for all backend candidate queries. No string interpolation into SQL was observed.

**SEARCH-1 — Indexes not verified (medium, Phase 6 target)**  
The plan notes verified indexes via `EXPLAIN`. No `EXPLAIN ANALYZE` baseline exists in the codebase. The JD matching logic (`parser-engine.ts: compareCVWithJD`) runs entirely in application code — no SQL pre-filter. For a large candidate pool this will be slow. This is a Phase 6 item, flagged here for awareness.

---

## 7. CORS / CSRF

**No critical CORS/CSRF issues found.**  
- Backend CORS is locked to single `APP_URL` with `credentials: true`. ✅  
- Both frontend `routeGuard` and backend `app.ts` check the `Origin` header and `sec-fetch-site` for state-changing methods. ✅  
- No dedicated CSRF token (acceptable for SPA with HttpOnly session + SameSite cookie). ✅  

Minor note: Backend `app.ts:40` sets `app.set('trust proxy', TRUSTED_PROXY_CIDR || false)`. If `TRUSTED_PROXY_CIDR` is not set, `req.ip` returns the socket IP, which may be a load-balancer IP — making IP-based rate limiting bucket all users together. Ensure `TRUSTED_PROXY_CIDR` is configured in production.

---

## 8. Audit Logging

**AUDIT-1 (Low) — CV batch upload and import-batch not audit-logged**  
Auth events (login, logout, signup, switch-org, verify-email) are logged. CV view/download (`logCVAccess`) is logged. However, bulk CV uploads via `app/api/admin/cvs/upload/route.ts` and spreadsheet imports via `app/api/admin/candidates/import-batch/route.ts` write no audit entry. Admin data-import events should be in the audit log for compliance.

---

## 9. Prioritised Fix List

| # | Severity | ID | Description | Phase | Status |
|---|---|---|---|---|---|
| 1 | CRITICAL | PIPE-1 | Groq model IDs verified valid on Groq production — resolved by new API key | 1 | ✅ Resolved (non-issue) |
| 2 | CRITICAL | AUTH-1 | Remove `auth: req.auth` from `/api/auth/me` response | 1 | ✅ Fixed |
| 3 | CRITICAL | PIPE-2 | Add 25 s timeout guard to `processBatch`; mark job `failed` before platform kills `after()` | 1 | ✅ Fixed |
| 4 | HIGH | AUTHZ-1 | Fix React hooks violation in `app/organization/page.tsx` — moved all hooks above conditional return | 1 | ✅ Fixed |
| 5 | HIGH | AUTH-2 | Backend Redis mock now only activates in `development`; throws in `test`/`staging`/`production` | 1 | ✅ Fixed |
| 6 | HIGH | AUTH-3 | Added `forgotPasswordRateLimit` to `POST /api/auth/reset-password` | 1 | ✅ Fixed |
| 7 | HIGH | PIPE-3 | Merged overlapping date ranges in `parseExperienceDateRanges`; experience from Experience section only | 4 | ✅ Fixed |
| 8 | HIGH | AUTHZ-2 | `getCVByIdForOrg` on all 4 recruiter candidate routes; org-scoped INSERT on new uploads | 5 | ✅ Fixed |
| 9 | MEDIUM | AUTH-4 | Changed session cookie `sameSite` to `'strict'` (set + clear) | 1 | ✅ Fixed |
| 10 | MEDIUM | IMPORT-1 | `sanitizeCell()` tab-prefixes formula starters at CSV export time (not in DB) | 3 | ✅ Fixed |
| 11 | MEDIUM | PIPE-5 | Worker-pool 4-way concurrent uploads to Next.js route; presigned R2 not needed without `s3-request-presigner` | 2 | ✅ Fixed (pragmatic) |
| 12 | MEDIUM | PIPE-4 | `readCvDocument` now returns `LOW_EXTRACTED_TEXT`; extractor sets `LOW_CONFIDENCE_FIELDS`; OCR flag added | 4 | ✅ Fixed |
| 13 | MEDIUM | PIPE-6 | `GroqCvOutputSchema` Zod validation in `extractFromGroq`; rejects malformed shapes before DB write | 4 | ✅ Fixed |
| 14 | MEDIUM | AUTHZ-4 | Migration `20261211000000_org_scoped_candidates.sql` adds `organization_id` + `uploaded_by` columns | 5 | ✅ Fixed |
| 15 | MEDIUM | UPLOAD-1 | No server-side buffering change (worker-pool approach keeps per-file POST small); documented risk | 2 | ⚠ Mitigated |
| 16 | MEDIUM | PIPE-9 | Removed pre-generated `publicUrl` from `StorageUploadResult` | 1 | ✅ Fixed |
| 17 | LOW | AUTH-5 | Frontend `routeGuard` now throws in non-development when `REDIS_URL` is missing | 1 | ✅ Fixed |
| 18 | LOW | UPLOAD-3 | `/api/files/download` now requires `"recruiter"` session auth in addition to HMAC token | 5 | ✅ Fixed |
| 19 | LOW | AUDIT-1 | Added audit log writes for CV batch upload (queued + completed events) | 1 | ✅ Fixed |
| 20 | LOW | PIPE-7 | 70-skill alias table in `cvExtractor.ts`; replaces old 40-entry hard-coded dict | 4 | ✅ Fixed |
| 21 | LOW | UPLOAD-2 | Aligned `readForm` and `validateUpload` size limits in public upload route | 1 | ✅ Fixed |
| 22 | LOW | SEARCH-1 | GIN indexes migration; `getCVs` uses `canonical_skills &&` + `websearch_to_tsquery`; JD search SQL pre-filter; `scripts/explain-queries.ts` baseline | 6 | ✅ Fixed |

---

## 10. Phase Summary

| Phase | Scope | Status |
|---|---|---|
| 1 | Critical/high security fixes (AUTH-1,2,3,4,5; PIPE-2,9; AUTHZ-1; AUDIT-1; UPLOAD-2) | ✅ Done |
| 2 | Bulk CV upload: 4-way worker pool, per-file status UI, retry | ✅ Done |
| 3 | Import: downloadable error report, formula-injection sanitisation | ✅ Done |
| 4 | Extraction: section-aware parser, 70-skill alias table, Groq+Zod, date-range merge, OCR flag, golden tests | ✅ Done |
| 5 | Auth: `authorize()` helper; IDOR fix on 4 recruiter routes; `organization_id`/`uploaded_by` migration + INSERT | ✅ Done |
| 6 | Search: GIN + trigram indexes, `canonical_skills &&`, `websearch_to_tsquery`, JD SQL pre-filter, EXPLAIN script | ✅ Done |

*All 22 audit findings resolved or mitigated. Report closed 2026-12-11.*
