# AGENTS.md

## Product

VimSlides is a keyboard-first web presentation editor. Slides are free-form boxes on a 16:9 canvas,
edited through Vim modes, scopes, motions, and ex commands; the mouse also works. It is not a
markdown-to-slides tool.

Read `documents/PRD.md` before product or editor decisions, and `documents/ARCHITECTURE.md` for
design direction. These describe intent and can be ahead of the implementation (for example,
immutable revisions and the export queue are not built yet); trust the code for current behavior.

## Workspace

Bun workspaces (`package.json`):

- `apps/web/` — `@vss/web`, React/Vite SPA. See `apps/web/AGENTS.md`.
- `apps/api/` — `@vss/api`, Elysia/Bun API. See `apps/api/AGENTS.md`.
- `packages/shared/` — `@vss/shared`, source-only schemas/types/constants. See
  `packages/shared/AGENTS.md`.

Read the relevant nested AGENTS.md before working in a workspace. Keep package-specific details
there, not here.

Stack: TypeScript, React 19, Vite, TanStack Router/Query, Tailwind CSS v4, shadcn/ui, Supabase
(Auth/Postgres), Elysia on Bun, and Zod.

## Commands

Run from the repo root with Bun:

- `bun run dev:web` / `bun run dev:api` — dev servers
- `bun run build:web` / `bun run build:api` — production builds
- `bun run start:web` / `bun run start:api` — serve built apps
- `bun run typecheck` — all workspaces
- `bun run format`, `format:w`, `lint`, `lint:w`, `check`, `check:w` — Biome

Biome scripts live only at the root; the same `bun run check:w` from a workspace will fail. CI runs
`biome ci --reporter=github .`, installs with `bun install --frozen-lockfile`, then builds both apps
and typechecks. Commit lockfile changes when dependencies change.

## Conventions

- Biome (`biome.json`) is the formatter/linter of record: 2 spaces, double quotes, semicolons
  `asNeeded`, organize imports on. Don't hand-format; run `bun run check:w` from the root.
- TypeScript is strict via `tsconfig.base.json`: `verbatimModuleSyntax`, `noUnusedLocals`/
  `noUnusedParameters`, `noUncheckedIndexedAccess`, `noEmit`, and more are inherited by all packages.
- Shared dependency versions are pinned in the root `package.json` catalog; prefer `catalog:` over
  duplicating versions in workspace manifests.
- Local Supabase lives in `supabase/`; LocalStack S3 runs through `compose.yml` on port 4566. The
  web and API server scripts read `$PORT`; locally the API uses 3000 and the web app is expected at
  3001.
- Never read, quote, create, or commit gitignored files (`.env`, `node_modules`,
  `dist`, `.tanstack`, `*.tsbuildinfo`, `.localstack`). Refer to env var names, not values. (`.env.local` is the ONLY file that's fine for viewing, nothing else)

## Presentation previews

The dashboard grid shows a thumbnail of each presentation's first slide, served from S3 — never
drawn client-side in the list, and the list endpoint never returns slide JSON.

- Generated in the browser at save time only (`:w`/`:wq`/`:x`/`ZZ` — the one `writeToCloud` path):
  a 1280x720 WebP canvas render of slide 1, uploaded via a presigned PUT to
  `previews/{userId}/{presentationId}/{version}.webp` (version = preview hash), then confirmed so
  the API stores `preview_key`/`preview_hash` and deletes the replaced object. The confirm response
  carries the fresh presigned `previewUrl` and the row's bumped `last_modified`; the client writes
  both into its list/single-get caches, so the dashboard card swaps thumbnails live without a
  reload and never mistakes its own confirm for a remote change. The API does no image processing;
  `GET /presentations` returns presigned GET URLs (`previewUrl`) instead.
- Generation is hash-gated (first slide + active theme + font + aspect + first-slide mirror
  state + `RENDERER_VERSION`), so unchanged first slides skip the draw/upload, and a failed
  generation never fails the save. Text boxes lay out through
  `layoutSlideTextBox` in `src/lib/slide-layout.ts` — the CSS shrink-to-fit width,
  pre-wrap/break-word wrapping, and align anchors the DOM renderer gets from CSS — so
  centered, right-aligned, and available-width-bound boxes land exactly where `StaticSlideBox`
  puts them; `scripts/verify-preview-text-layout.py` compares the two in a real browser (no test
  suite exists; run it after any renderer change). Images load before anything draws (paint order
  = box z-order). A CORS-readable image draws its pixels at the DOM's rect — heights for element
  drawables and placeholders come from an offscreen `<img>` rendered-height measurement (the
  exact CSS rule), so ratio-less images like dimensionless SVGs match the DOM's default object
  height; a dead URL draws nothing, matching present mode's collapsed img. With mirrors (below)
  most external images become CORS-readable and render as real pixels; placeholders remain only
  for failed mirrors. Generation waits up to ~10s for pending first-slide mirrors before
  drawing with whatever is ready.
- Env vars: existing `S3_*`/`AWS_*` set plus optional `S3_PREVIEW_UPLOAD_EXPIRY_SECONDS`
  (default 300) and `S3_PREVIEW_GET_EXPIRY_SECONDS` (default 3600). Production bucket, CORS for
  the web origins, and IAM scoped to the `previews/` prefix are provisioned manually — report and
  propose, never create from the repo. Bucket CORS must allow GET and HEAD (not just PUT) from the
  web origins: slide images live in the same bucket and the thumbnail generator fetches them
  cross-origin.

## Slide image mirrors

External images referenced by slides are copied once into S3 under `mirrors/{sha256(url)}.{ext}`
so the preview canvas can read them (our bucket sends CORS headers) and slides stop depending on
third-party hosts. Slides JSON is never rewritten; a global `mirrors` table keyed by
`sha256(normalized original URL)` maps the original URL to the mirrored object. No proxy, no CDN,
no backfill/cron: existing decks pick up mirrors on their next save.

- After a slides save succeeds, the API enqueues mirror fetches (fire-and-forget, never awaited by
  the save) for image URLs that are not already ours and have no mirror row; stale `pending` rows
  older than ~10 minutes re-kick. `GET /presentations/:id` carries a `mirrors` map of
  `{ originalUrl: presignedUrl }` for `ready` mirrors, and every renderer (editor, present, print,
  preview canvas) resolves through the map, falling back to the original URL.
- Mirror GET expiry is env-tunable (`S3_MIRROR_GET_EXPIRY_SECONDS`, default 7 days) so long-lived
  editor sessions rarely hit an expired URL; when one fails, renderers refresh the map once per
  failure episode (the same pattern as dashboard thumbnails).
- The fetcher stores bytes verbatim — the server never decodes, resizes, or parses an image — and
  is SSRF-hardened: http/https and ports 80/443 only, no URL credentials, DNS resolved in-process
  and rejected when any resolved address is loopback, private, link-local (including
  169.254.169.254), unspecified, multicast, or an IPv6/IPv4-mapped equivalent; connections are
  pinned to the validated IP while Host/SNI keep the original hostname, so DNS rebinding cannot
  swap the target; redirects (max 3) are re-validated at every hop; no cookies or auth are
  forwarded; timeouts ~5s connect / ~15s total; streaming size caps (10 MB raster, 1 MB SVG)
  enforced against lying Content-Lengths; content accepted only by magic bytes (PNG, JPEG, WebP,
  GIF, SVG with a `<svg` root and no DOCTYPE/ENTITY); objects stored under the `mirrors/` prefix
  with a server-chosen Content-Type and `Content-Disposition: attachment`.
- Failure policy: permanent errors (blocked address, wrong type, too large, 4xx) mark the row
  `failed` with a reason and no retry; transient errors (timeouts, 5xx) retry up to 3 times with
  backoff; failed rows re-attempt only after a ~24h cooldown. Limits: global and per-user fetch
  concurrency caps, and at most ~50 images mirrored per save.
- The `mirrors` table has no RLS policies: API-only access through a service-role client, so
  clients can neither read nor write it directly. The API's S3 permissions for mirroring are
  scoped to the `mirrors/` prefix (Put/Get).
- Env: `SUPABASE_SERVICE_ROLE_KEY` (mirroring disabled with a loud log when absent), optional
  `S3_MIRROR_GET_EXPIRY_SECONDS`, and dev-only `MIRROR_ALLOW_PRIVATE_HOSTS` (bypasses the
  private-address and port checks so local fixture servers can be fetched; the API refuses to
  start in production with it enabled).
- Production hardening, documented here only: the API role needs IMDSv2 with hop limit 1, and
  egress restrictions (an allow-list of DNS/IP destinations) are recommended. Report and propose,
  never create from the repo.

## User profiles and names

`public.profiles` holds the signed-in user's first and last name: `user_id` (pk, referencing
`auth.users` on delete cascade), `first_name`/`last_name` (not null, 1-50 chars, trimmed), and
timestamps with an updated-at trigger. RLS allows `authenticated` select/insert/update of the
caller's own row only; no delete policy and nothing for `anon`. A row exists only once the user
has set names — no signup trigger, no backfill; a missing row means "no names yet" and reads as
null names.

- Validation lives in `@vss/shared` (`profile.schemas.ts`): NFC-normalize, trim, collapse
  inner whitespace runs, 1-50 chars, must start with a Unicode letter, and only letters,
  combining marks, spaces, hyphens, periods, and straight/curly apostrophes after it. The DB
  check constraints only cover length and trimming — Postgres can't do Unicode classes.
- API endpoints (all authenticated, user id always from the session): `GET /profile` (null
  names for a missing row), `POST /profile/onboarding` and `PUT /profile` (both validated by
  the shared schema and both upserts — existing users may have no row), scoped by
  `.eq("user_id", jwtClaims.sub)` with RLS as defense in depth.
- Onboarding: the sign-up form collects both names (required, inline errors, autocomplete
  `given-name`/`family-name`). When sign-up yields a session immediately, the names submit
  right away; with email confirmation required they are stashed and submitted on the first
  authenticated load. Existing users are never forced through onboarding.
- Display: wherever the app showed the generic "My account" label (sidebar footer, navbar
  user dropdown), the full name replaces it when set — truncated with an ellipsis and a
  title tooltip, with "My account" kept as the fallback for users without names (never
  null/undefined/empty). Sidebar initials derive from the first name when present.
- The settings page has an Account section: prefilled names, the same validation, save
  disabled until valid and changed, and its own feedback; on success the profile query cache
  is written directly so the sidebar and dashboard update immediately, without a reload.
  Email, password, avatar, and account deletion are future additions to that section.

## Deployment

Production runs on Render (workspace `My Workspace`) as two Free web services declared in
`render.yaml` (Node runtime with Bun from the root `bun.lock`; `rootDir` is the repo root):

- `vimslides-api` → `https://vimslides-api.onrender.com`: build `bun install --frozen-lockfile &&
  bun run build:api`, start `bun run start:api`. Env (Render sets `NODE_ENV=production` itself at
  runtime, which activates the `MIRROR_ALLOW_PRIVATE_HOSTS` startup guard — don't set either var):
  `FRONTEND_URL=https://vimslides.onrender.com`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`,
  `SUPABASE_JWKS_URL`, `SUPABASE_SERVICE_ROLE_KEY` (without it mirroring stays disabled), and S3
  (`S3_REGION=us-east-2` — the bucket lives in Ohio, not us-east-1,
  `S3_BUCKET=vimslides-assets-prod`,
  `S3_PUBLIC_URL=https://vimslides-assets-prod.s3.us-east-2.amazonaws.com`,
  `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` from the scoped `vimslides-s3-uploader` IAM user).
  Leave `S3_ENDPOINT` unset in production (real AWS).
- `vimslides` → `https://vimslides.onrender.com`: build `bun run build:web`, start
  `bun run start:web` (`serve -s dist -l $PORT`, SPA fallback to `index.html`, binds all interfaces
  — a web service, not a static site). `VITE_API_URL`, `VITE_SUPABASE_URL`, and
  `VITE_SUPABASE_PUBLISHABLE_KEY` are baked in at build time.

There is no `/health` route (auth middleware returns 401), so both rely on Render's default TCP
health check. `vimslides-assets-prod` bucket CORS must allow the frontend origin with
`GET`/`PUT`/`HEAD` for presigned asset uploads, preview uploads/reads, and mirrors; the
`VimSlidesS3Access` policy is scoped to `previews/`, `mirrors/`, and `users/` prefixes plus
`s3:ListBucket` for the startup bucket check.

## Generated files

Do not hand-edit generated files:

- `apps/web/src/routeTree.gen.ts` — regenerate with `bun run generate-routes` or the web build.
- `apps/api/src/types/database.types.ts` and `packages/shared/src/types/database.types.ts` — keep in
  sync via generation, not manual copies.
- `dist/`, `.tanstack/`, and `*.tsbuildinfo` are build artifacts.

## Before committing

From the root, run `bun run check:w` and `bun run typecheck`. Build the affected app if you changed
build or runtime code.
