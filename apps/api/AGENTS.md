# AGENTS.md

VimSlides is a keyboard-first web presentation editor: free-form boxes on a 16:9 canvas driven by
Vim modes, scopes, motions, and ex commands. It is not markdown-to-slides; the mouse still works.
Product intent lives in `documents/PRD.md`, design direction in `documents/ARCHITECTURE.md`. Follow
the root `AGENTS.md` for workspace-wide rules.

Scope: `@vss/api`, the Elysia/Bun HTTP API behind the web editor.

## Stack and commands

Elysia on Bun, Zod validation, Supabase Auth/middleware and Postgres, AWS S3 presigned uploads, and
shared schemas from `@vss/shared`.

From `apps/api`:

- `bun run dev` — watch mode on `$PORT` (local API is 3000)
- `bun run build` — bundles `src/index.ts` into `dist/`
- `bun run start` — runs the bundle
- `bun run typecheck`

From the root, use `bun run dev:api`, `bun run build:api`, and `bun run start:api`. Biome runs only
from the root. There is no test suite configured.

## Critical wiring

`src/index.ts` exports `app`, the `App` type consumed by the web Eden client, and a default
`{ fetch }` handler. Keep the wrapper intact:

```ts
export default {
  fetch: wrapElysia(supabaseEntries, (req) => app.handle(req)),
}
```

`supabaseCtx()` reads contributions handed off through a `WeakMap`; serving `app.handle` directly
throws. `supabaseEntries` applies CORS, requires claims, and creates the Supabase client.

## Structure

- `src/routes/presentations.ts` — all presentation endpoints and local slide Zod schemas.
- `src/routes/preview.ts` — presentation preview presign/confirm endpoints.
- `src/routes/profile.ts` — the signed-in user's names: `GET /profile` (null names without a
  row), `POST /profile/onboarding` and `PUT /profile` (shared-schema-validated upserts of the
  caller's row — both are upserts because a user may have no row yet). Every handler derives
  the user from `jwtClaims.sub` and scopes queries by it; RLS is defense in depth.
- `src/routes/mirrors.ts` — `POST /mirrors/resolve`: statuses and presigned URLs for a list of
  image URLs (used by the editor to poll pending mirrors and refresh expired ones).
- `src/middleware/error.ts` — `ApiError`, validation → 422, not found → 404, fallback → 500.
- `src/lib/clients/supabase/` — `supabaseEntries`, `supabaseCtx`, and `wrapElysia`.
- `src/lib/mirrors/` — the image mirroring service: `normalize.ts` (URL normalization + sha256
  keys), `ssrf.ts` (in-process DNS resolution and address validation, IP pinning), `sniff.ts`
  (magic-byte allowlist, streaming size caps), `fetcher.ts` (pinned-IP HTTP client with
  redirect re-validation and timeouts), `service.ts` (trigger enqueue, fetch tasks with
  retry/cooldown/concurrency limits, resolution map). Uses the service-role Supabase client —
  the `mirrors` table has no RLS policies and is never exposed through the per-request client.
- `src/lib/s3.ts` — S3 client, presigned PUT URLs, asset deletion, and `getPreviewUrl(key)`, the
  single seam that mints presigned GET URLs for previews (swap in a CDN here later);
  `putMirrorObject`/`getMirrorUrl` do the same for mirrors.
- `src/types/database.types.ts` — generated Supabase types; do not hand-edit.

## Routes and data rules

- All `/presentations` endpoints are authenticated: create, list, get by `public_id` UUID, patch,
  delete, and create an asset upload URL.
- A successful slides PATCH fire-and-forgets `enqueueMirrorFetches(slides, userId)` — the save
  response never waits on it. `GET /presentations/:id` also returns a `mirrors` map
  (`{ originalUrl: presignedUrl }`) for the `ready` mirrors of that presentation's image URLs.
- `POST /mirrors/resolve` takes `{ urls: string[] }` and returns `{ [url]: { url: presigned |
  null, status: "ready" | "pending" | "failed" | "none" } }` — the editor uses it to poll pending
  first-slide mirrors at preview time and to refresh expired presigned URLs; it only ever reads
  mirror state, never triggers fetches.
- Mirror fetch policy: URLs already ours (under `S3_PUBLIC_URL/`) are skipped; at most ~50 URLs
  per save; `pending` rows stale for ~10 minutes re-kick; `failed` rows retry only after a ~24h
  cooldown; permanent failures (blocked address, wrong type, too large, 4xx) never retry;
  transient ones (timeouts, 5xx) retry up to 3 times with backoff. Concurrency is capped globally
  and per user.
- Mirror objects are stored verbatim under `mirrors/{sha256(normalized url)}.{ext}` (extension
  from the sniffed type, never the URL) with a server-chosen Content-Type and
  `Content-Disposition: attachment`. The fetcher never decodes, resizes, or parses image bytes;
  a declared Content-Length is a hint, never a terminator — reading past it is rejected as a
  lie, stopping short of it retries as truncation; see the root AGENTS.md for the full
  SSRF/limits contract. `MIRROR_ALLOW_PRIVATE_HOSTS`
  bypasses the private-address and port checks for local fixtures only — the app refuses to
  start when it is enabled in production (`NODE_ENV=production`).
- Preview endpoints (`src/routes/preview.ts`): `POST /presentations/:id/preview/upload-url`
  returns `{ uploadUrl, key }` for a presigned PUT under
  `previews/{userId}/{publicId}/{version}.webp`; `POST /presentations/:id/preview/confirm` takes
  `{ key }` only, verifies the key belongs to the caller's presentation, stores
  `preview_key`/`preview_hash`, deletes the replaced object, and returns
  `{ ok, previewUrl, last_modified }` — the fresh presigned GET URL plus the row's bumped
  `last_modified`, so clients can adopt both without a refetch. There is no DELETE preview
  endpoint: a presentation always has at least one slide, so a preview is only ever replaced.
- Preview confirm bumps `last_modified` (the `trg_sync_presentation_metadata` trigger fires on
  every UPDATE). No consumer may treat `last_modified` as "content changed" — content checks must
  compare content, never timestamps.
- `GET /presentations` selects explicit summary columns only — never the `slides` jsonb — and
  maps each row's `preview_key` through `getPreviewUrl(key)` so rows carry `previewUrl` and no
  slide content. Presentation delete also removes its S3 preview object.
- Scope every query by owner via `.eq("user_id", jwtClaims.sub)`. Handlers receive `supabase` and
  `jwtClaims` from the middleware.
- Validate bodies/params with Zod. Use shared schemas from `@vss/shared` for patch/delete; local
  slide box schemas live in the route file and must stay in sync with the web editor.
- Presentation slides are stored as `jsonb`; the DB trigger keeps `slide_count` and
  `last_modified` in sync.
- Throw `ApiError` for expected database failures so the error plugin preserves the status.

## Environment and infra

Use env var names only; never commit or quote `.env.local` values. Required names include `PORT`,
`FRONTEND_URL` (CORS), Supabase URL/keys and `SUPABASE_JWKS_URL`, and S3 region/bucket/public URL,
credentials, plus optional `S3_ENDPOINT` for LocalStack. Preview URL expiry is env-tunable:
optional `S3_PREVIEW_UPLOAD_EXPIRY_SECONDS` (default 300) and `S3_PREVIEW_GET_EXPIRY_SECONDS`
(default 3600). Mirroring needs `SUPABASE_SERVICE_ROLE_KEY` (the service runs disabled with a loud
startup log when absent), optional `S3_MIRROR_GET_EXPIRY_SECONDS` (default 7 days), and dev-only
`MIRROR_ALLOW_PRIVATE_HOSTS` (default off; the app refuses to start in production with it enabled).
Local Supabase runs via `supabase/`; LocalStack via `compose.yml` on port 4566.

Production hardening for the mirror fetcher, documented only — report and propose, never create:
the API role needs IMDSv2 with hop limit 1, IAM scoped to the `mirrors/` prefix (Put/Get), and
egress restrictions (an allow-list of DNS/IP destinations) are recommended.

There is no `/health` route: every request goes through the auth middleware and returns 401
without a token, so Render relies on the default TCP health check (never set a `healthCheckPath`).

## Before committing

Run `bun run check:w` and `bun run typecheck` from the repo root. Rebuild if you changed the
bundled entry or exports.
