# AGENTS.md

VimSlides is a keyboard-first web presentation editor: free-form boxes on a 16:9 canvas driven by
Vim modes, scopes, motions, and ex commands. It is not markdown-to-slides; the mouse still works.
Product intent lives in `documents/PRD.md`, design direction in `documents/ARCHITECTURE.md`. Follow
the root `AGENTS.md` for workspace-wide rules.

Scope: `@vss/web`, the browser SPA only.

## Stack and commands

TypeScript, React 19, Vite, TanStack Router file routes + TanStack Query, Tailwind CSS v4,
shadcn/base-vega UI, Supabase auth, and an Eden treaty client typed from `@vss/api`. This is a plain
SPA: no TanStack Start, SSR, or server functions.

From `apps/web`:

- `bun run dev` — Vite dev server; requires `$PORT` (local web is 3001)
- `bun run build` — regenerates the route tree, then Vite build
- `bun run typecheck`
- `bun run generate-routes` — regenerate TanStack route tree
- `bun run preview` / `bun run start` — also require `$PORT`

From the root, use `bun run dev:web` and `bun run build:web`. Biome (`check`, `check:w`, etc.) runs
only from the root. There is no test suite configured.

## Structure

- `src/routes/` — file routes: `__root.tsx`, pathless `_public.tsx` and `_authenticated.tsx`
  layouts, `presentations/` dashboard/editor, and `docs/`. Both auth pages guard their reverse
  direction with `beforeLoad` + `supabase.auth.getSession()`: a signed-in user landing on
  `/login` or `/sign-up` is redirected to the dashboard (or the `?redirect=` target for login)
  before anything renders, so the form never flashes; signed-out users always see the forms.
  There are no OAuth/reset/confirm callback routes to exempt (`/forgot-password` is a dead
  link that renders not-found).
- `src/components/services/presentations/canvas/` — editor UI and box/slide types.
- `src/components/services/presentations/home/` — dashboard, commands, and CRUD dialogs.
- `src/components/pages/` — landing, docs, and about content.
- `src/components/ui/` — shadcn/base-vega primitives; add/update via the shadcn CLI using
  `components.json`.
- `src/lib/preview-thumbnail.ts` — save-time preview pipeline: a 1280x720 canvas render of the
  first slide that mirrors `StaticSlideBox` through the shared `layoutSlideTextBox`
  (`src/lib/slide-layout.ts`: CSS shrink-to-fit content width, pre-wrap/break-word wrapping, and
  align anchors — the two cannot drift, and
  `scripts/verify-preview-text-layout.py` checks it in a real browser),
  token colors resolved via `getComputedStyle`, and `document.fonts.load()` before drawing. All
  images load first (`Promise.all`), then boxes paint in z-order: images resolve through the
  mirror map first (`fetch` + `createImageBitmap`, falling back to a CORS `<img>` for SVGs) and
  draw their pixels at the DOM's rect when readable — heights come from an offscreen `<img>`
  rendered-height measurement (the exact CSS replaced-element rule, so dimensionless SVGs match
  the DOM's default object height); unreadable ones draw a neutral placeholder at
  that same rect; dead URLs draw nothing
  (present mode's collapsed img). Uploads via presigned PUT, confirms via the API, gated by
  `SHA-256({ firstSlide, mirrorState, theme, fontFamily, aspect, RENDERER_VERSION })` against the
  stored preview hash, single-flight with latest-wins. Runs after `writeToCloud` resolves; never
  blocks or fails the save, and nothing else may trigger it. If first-slide mirrors are still
  pending, it polls `POST /mirrors/resolve` for up to ~10s before drawing with whatever is ready.
  On confirm it writes the returned `previewUrl`/`last_modified` into the user's list and
  single-get caches via the module-level query client, so the dashboard thumbnail swaps in live,
  mounted or not.
- `src/lib/slide-mirrors.ts` — the `MirrorMap` type and `resolveImageUrl(src, mirrors)` helper:
  every renderer (editor boxes, present/print `StaticSlideBox`, filmstrip, preview canvas)
  resolves image srcs through the mirror map with original-URL fallback. The map comes from the
  presentation GET; when a mirror URL fails in a long-lived session, the canvas refreshes the
  presentation once per failure episode (re-armed on a successful load) so presigned expiry
  never breaks images.
- `src/lib/query-client.ts` — the app-wide TanStack Query client, module-level so non-React code
  (the preview pipeline) can write confirmed results straight into the cache.
- `src/hooks/use-vim-slides.ts` — editor state and key handling (modes, motions, ex commands,
  undo/redo, local drafts, cloud writes). Changes here affect the core workflow. After a preview
  confirm it adopts the returned `last_modified` as its sync point (and refreshes a dirty deck's
  registry entry), so the confirm's own bump is never treated as a remote change.
- `src/lib/clients/` — Eden API client (`api/`) and Supabase client (`supabase/`);
  `src/lib/auth/get-auth-headers.ts` supplies the bearer token for API calls.
- `src/hooks/use-profile.ts` — the user-scoped profile query (`GET /profile`) plus
  `profileFullName`, the "First Last" display helper (null without names, so callers keep
  their fallback label — never null/undefined/empty rendered).
- `src/hooks/use-name-fields.ts` — controlled first/last-name field state with per-field
  validation from the shared schema, shared by the sign-up form and the settings Account
  section (inline errors, autocomplete `given-name`/`family-name`).
- `src/lib/pending-profile-names.ts` — the sign-up → first-sign-in handoff for names when
  email confirmation delays the session: sign-up stashes the validated names; the
  authenticated layout submits them once (onboarding upsert) and clears the stash.
- `src/index.css` — Tailwind v4 tokens, Catppuccin light/dark palettes, and fonts.
- `src/routeTree.gen.ts` — generated; do not edit.

## Data and auth

- TanStack Query owns server state; CRUD currently lives in the route components with
  `useQuery`/`useMutation` and invalidation, not route loaders.
- API calls go through `api.presentations...` with `getAuthHeaders()`. Keep request/response shapes
  aligned with `apps/api` and `@vss/shared`. The presentations LIST response is a summary shape
  (`PresentationSummary` from `@vss/shared`): metadata plus `previewUrl`, never the `slides` jsonb.
  The single-presentation GET response additionally carries `mirrors`
  (`{ originalUrl: presignedUrl }` for ready mirrors) — an API-response field, not a DB column;
  `POST /mirrors/resolve` returns per-URL mirror statuses for polling and expiry refreshes.
  Dashboard grid cards render `<img src={previewUrl}>` in a fixed 16:9 container whose state is
  keyed to the current URL: a card that starts without a preview mounts the image when one arrives,
  a URL swap shimmers until the new image loads, and null or failed URLs (including expired
  presigned URLs) show an identical-size "No preview" tile (one list refetch per
  failure episode — a fresh URL gets a second chance, a broken preview settles);
  the single-presentation GET still returns full slides.
- `_authenticated.tsx` guards routes with `supabase.auth.getSession()` and exposes `user` through
  route context. On mount it also consumes any pending onboarding names (see
  `src/lib/pending-profile-names.ts`): one authenticated onboarding upsert, then the stash is
  cleared — new sign-ups get their profile row at first sign-in, existing users never see a
  gate.
- Account display: the sidebar footer and navbar user dropdown show the profile full name when
  set (truncate + `title` tooltip for long names; the sidebar initial comes from the first
  name) and keep their existing "My account" label as the fallback when no profile row exists.
  The settings Account section writes the profile query cache directly on save, so the sidebar
  and navbar update immediately without a reload.
- Edits live in memory (no `localStorage` for presentation data); `:w`/`:wq` confirm the write first
  (W/Esc keys; `:w!`/`:wq!` skip the confirmation — the setting that disables it will plug into
  `handleCloudWrite`), clear Dirty, and error with E37 when the buffer matches cloud — bang never
  bypasses that check, so no empty writes reach the DB. Clean buffers that diverge from cloud still
  write.
  `:export raw` downloads the slides JSON, `:export pdf` prints. `:import [source]` runs an import
  source directly; imports save to cloud immediately (clean baseline). Cloud writes are explicit
  via ex commands such as `:w`, `:wq`, and `:x`.
- Query keys are user-scoped (`["presentations", user.id, ...]`, `["presentation", user.id, id]`)
  and sign-out clears the query cache and session sync flags, so another account never sees cached
  rows or flags from the previous one.

## shadcn

`components.json` is the source of truth: style `base-vega`, TSX/no RSC, `hugeicons` and TablerIcons icons, CSS
variables in `src/index.css`, `@/` aliases, and `@supabase`/`@ballmac` registries. Add or update
primitives in `src/components/ui/` with the shadcn CLI instead of hand-rolling equivalents.

Follow the shadcn way of composing UI rather than hand-rolling equivalents. For example, use
`Button` from `@/components/ui/button` for actions; if the element must be a TanStack Router `Link`,
apply `buttonVariants(...)` to its `className` rather than wrapping or nesting a `Button`. Variants
come from `cva`; `cn` comes from the `cn` package (`src/lib/utils.ts` re-exports it). Theme tokens
live in `src/index.css` (`@import "shadcn/tailwind.css"` plus Catppuccin palettes); change tokens
there, not per component.

`.prettierrc`/`.prettierignore` are shadcn/Tailwind setup config, not the repo formatter: the plugin
sorts Tailwind classes in `cn`/`cva` calls against `src/index.css`. Biome is the only formatter and
linter we run. If a future check confirms no shadcn CLI or registry step needs them (no Prettier
scripts/deps, plugin, or CLI references), remove both files and re-run a shadcn add to verify.

## Conventions and quirks

- Import alias `@/*` maps to `./src/*`; strict TypeScript options are inherited from the root config.
- `$PORT` must be set for all server scripts; it is not defined in `apps/web/.env.local`.
- Production (Render) runs `bun run start:web`, which serves `dist/` with `serve -s` on `$PORT`
  (SPA fallback to `index.html`) — a web service, not a static site. `VITE_*` vars are baked at
  build time; changing them requires a rebuild/redeploy.
- Deep-link redirect after login: the auth guard and login route use `?redirect=` (validated by
  `validateSearch`); the login form honors it and falls back to the legacy `?next=` spelling.

## Before committing

Regenerate routes if route files changed, then run `bun run check:w` and `bun run typecheck` from the
repo root.
