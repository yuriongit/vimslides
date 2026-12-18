import type { PresentationSummary } from "@vss/shared"
import {
  getImageRenderedWidth,
  type ImageBox,
  isImageBox,
  type Slide,
  type TextBox,
} from "@/components/services/presentations/canvas/vim-slides.types"
import { getAuthHeaders } from "@/lib/auth/get-auth-headers"
import { api } from "@/lib/clients/api/api.client"
import { supabase } from "@/lib/clients/supabase/supabase.client"
import { queryClient } from "@/lib/query-client"
import {
  resolveAdaptiveColor,
  SLIDE_ASPECT,
  SLIDE_LOGICAL_HEIGHT,
  SLIDE_LOGICAL_WIDTH,
  TEXT_BOX_LINE_HEIGHT,
  TEXT_BOX_MAX_WIDTH,
  TEXT_BOX_PADDING_X,
  TEXT_BOX_PADDING_Y,
} from "@/lib/slide-layout"
import { type MirrorMap, resolveImageUrl } from "@/lib/slide-mirrors"

/**
 * Save-time preview thumbnails. The browser draws the first slide onto a
 * small offscreen canvas (never the full slide downscaled), uploads the
 * WebP straight to S3 via a presigned PUT, and confirms so the API stores
 * the reference. The server never touches image bytes.
 *
 * Runs only from the one cloud-write path in `use-vim-slides`; failures are
 * logged and never surfaced, and the stored hash only moves on success so
 * a failed generation retries on the next save.
 */

/** Bump whenever the renderer's output changes, so existing previews
 * regenerate on their next save. */
export const RENDERER_VERSION = 5

/** Rendered at 2x the old size: 640x360 showed gray noise and banding on
 * dark backgrounds. The height derives from the deck's aspect. */
const PREVIEW_WIDTH = 1280
const PREVIEW_HEIGHT = Math.round(
  (PREVIEW_WIDTH * SLIDE_LOGICAL_HEIGHT) / SLIDE_LOGICAL_WIDTH,
)
const DRAW_SCALE = PREVIEW_WIDTH / SLIDE_LOGICAL_WIDTH
const WEBP_QUALITY = 0.92
/** Presigned uploads cannot enforce size; the client guards it instead.
 * Doubled render size needs the larger headroom. */
const MAX_PREVIEW_BYTES = 1024 * 1024

export interface PreviewHashInput {
  slide: Slide
  /** Per-src mirror readiness of the first slide: a mirrored draw differs
   * from an original-URL draw, so a mirror landing between saves must
   * regenerate. Booleans only — presigned URLs churn and must not hash. */
  mirrors: Record<string, boolean>
  /** Applied theme at save time ("light" | "dark"); colors are resolved
   * from live computed styles, so the hash must key off the same theme. */
  theme: string
  fontFamily: string
  aspect: string
}

export async function computePreviewHash(input: PreviewHashInput) {
  const payload = JSON.stringify({
    ...input,
    rendererVersion: RENDERER_VERSION,
  })
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(payload),
  )
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("")
}

/** First-slide image srcs mapped to their mirror readiness. */
function mirrorHashState(
  slide: Slide,
  mirrors: MirrorMap,
): Record<string, boolean> {
  const state: Record<string, boolean> = {}
  for (const box of slide.boxes) {
    if (isImageBox(box)) state[box.src] = mirrors[box.src] !== undefined
  }
  return state
}

const MIRROR_WAIT_MS = 10_000
const MIRROR_POLL_INTERVAL_MS = 1_000

/**
 * Boundedly wait for first-slide mirrors that are still pending: the save
 * that triggered this generation also triggered their fetch, so a poll
 * usually sees `ready` or `none`/`failed` immediately and never sleeps.
 * Whatever is ready when the deadline hits (or all along) is what draws.
 */
async function waitForPendingMirrors(
  slide: Slide,
  mirrors: MirrorMap | null,
): Promise<MirrorMap> {
  const effective: MirrorMap = { ...(mirrors ?? {}) }
  const pending = slide.boxes
    .filter(isImageBox)
    .map((box) => box.src)
    .filter((src) => effective[src] === undefined)
  if (pending.length === 0) return effective

  const deadline = Date.now() + MIRROR_WAIT_MS
  for (;;) {
    const headers = await getAuthHeaders()
    const { data: statuses, error } = await api.mirrors.resolve.post(
      { urls: pending },
      { headers },
    )
    if (error || !statuses) {
      // Resolution is advisory: draw with whatever we already have.
      return effective
    }
    const stillPending: string[] = []
    for (const [src, resolution] of Object.entries(statuses)) {
      if (resolution.status === "ready" && resolution.url) {
        effective[src] = resolution.url
      } else if (resolution.status === "pending") {
        stillPending.push(src)
      }
    }
    if (stillPending.length === 0 || Date.now() >= deadline) {
      return effective
    }
    await new Promise((resolve) => setTimeout(resolve, MIRROR_POLL_INTERVAL_MS))
  }
}

// --- color resolution -------------------------------------------------------
// Mirrors getBoxColorProps: theme tokens resolve to their live computed
// values, raw CSS colors pass through, invalid values fall back.

function resolveCssColor(value: string): string | null {
  const probe = document.createElement("span")
  probe.style.display = "none"
  document.body.append(probe)
  try {
    probe.style.color = ""
    probe.style.color = value
    if (!probe.style.color) return null
    return window.getComputedStyle(probe).color || null
  } finally {
    probe.remove()
  }
}

function boxFillStyle(rawColor?: string): string {
  const color = resolveAdaptiveColor(rawColor)
  const value = color.startsWith("text-")
    ? `var(--${color.slice("text-".length)})`
    : color
  return resolveCssColor(value) ?? "rgba(0, 0, 0, 0.87)"
}

function slideFillStyle(background?: string): string {
  if (!background) return resolveCssColor("var(--background)") ?? "#ffffff"
  return (
    resolveCssColor(background)
    ?? resolveCssColor("var(--background)")
    ?? "#ffffff"
  )
}

// --- text layout ------------------------------------------------------------
// whitespace-pre-wrap plus overflow-wrap: break-word, wrapped at the box's
// content width. Runs of spaces collapse to one — invisible at thumbnail
// size, and the only fidelity trade in this renderer.

interface LaidOutLine {
  text: string
  width: number
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): LaidOutLine[] {
  const lines: LaidOutLine[] = []
  for (const raw of text.split("\n")) {
    if (raw === "") {
      lines.push({ text: "", width: 0 })
      continue
    }
    let current = ""
    let currentWidth = 0
    const flush = () => {
      lines.push({ text: current, width: currentWidth })
      current = ""
      currentWidth = 0
    }
    for (const word of raw.split(" ")) {
      const token = current === "" ? word : ` ${word}`
      let width = ctx.measureText(token).width
      if (current !== "" && currentWidth + width > maxWidth) {
        flush()
        width = ctx.measureText(word).width
        current = word
        currentWidth = width
      } else {
        current += token
        currentWidth += width
      }
      // A single word wider than the box hard-breaks like break-word.
      while (currentWidth > maxWidth && current.length > 1) {
        let cut = current.length - 1
        while (
          cut > 1
          && ctx.measureText(current.slice(0, cut)).width > maxWidth
        ) {
          cut--
        }
        const head = current.slice(0, cut)
        lines.push({ text: head, width: ctx.measureText(head).width })
        current = current.slice(cut)
        currentWidth = ctx.measureText(current).width
      }
    }
    flush()
  }
  return lines
}

// --- drawing ----------------------------------------------------------------

/**
 * CORS-gated pixel load: `fetch` (not `<img>`) so a missing
 * Access-Control-Allow-Origin header can never taint the canvas.
 * `cache: "no-store"` is required: the editor displays this same URL via a
 * plain `<img>` first, whose non-CORS response lands in the HTTP cache — a
 * later CORS fetch would hit that entry and fail with net::ERR_FAILED
 * instead of re-requesting with an Origin header.
 */
async function loadImageDrawable(
  url: string,
): Promise<
  | { kind: "raster"; drawable: ImageBitmap }
  | { kind: "element"; drawable: HTMLImageElement }
> {
  const res = await fetch(url, { mode: "cors", cache: "no-store" })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const blob = await res.blob()
  try {
    return { kind: "raster", drawable: await createImageBitmap(blob) }
  } catch {
    // SVGs (and rare decode quirks): an <img> decode works where
    // createImageBitmap cannot; crossOrigin keeps the canvas untainted.
    // Mirror URLs are displayed with crossOrigin too, so the HTTP cache
    // entry is CORS-safe to reuse here.
    return await new Promise<{ kind: "element"; drawable: HTMLImageElement }>(
      (resolve, reject) => {
        const img = new Image()
        img.crossOrigin = "anonymous"
        img.onload = () => resolve({ kind: "element", drawable: img })
        img.onerror = () => reject(new Error("Image failed to decode"))
        img.src = url
      },
    )
  }
}

/**
 * Size probe for images the canvas cannot read: a plain `<img>` loads
 * cross-origin images fine (the browser only blocks pixel read-back).
 * Instead of naturalWidth ratio math, the probe measures the RENDERED
 * rect of an offscreen img at the box's rendered width with height:auto —
 * the exact CSS replaced-element rule the DOM applies, so ratio-less
 * images (dimensionless SVGs, whose natural 300x150 is a default object
 * size, not an aspect) come out at the same height the DOM shows.
 */
function probeRenderedHeight(url: string, width: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      img.style.position = "fixed"
      img.style.left = "-99999px"
      img.style.top = "0px"
      img.style.width = `${width}px`
      img.style.height = "auto"
      document.body.append(img)
      try {
        const height = img.getBoundingClientRect().height
        if (height > 0) resolve(height)
        else reject(new Error("Image renders no height"))
      } finally {
        img.remove()
      }
    }
    img.onerror = () => reject(new Error("Image failed to load"))
    img.src = url
  })
}

/**
 * A slide image, prepared for drawing:
 * - `bitmap` — CORS allowed the read; draw the pixels at the rect the DOM
 *   shows (`height: auto`, so the height comes from the natural aspect).
 * - `rect` — CORS blocked the read but the image is alive; a neutral
 *   placeholder fills exactly the rect the DOM shows.
 * - `dead` — the URL does not load at all; present mode renders that as a
 *   collapsed 0x0 img, so nothing is drawn.
 */
type PreparedImage =
  | {
      kind: "bitmap"
      drawable: ImageBitmap | HTMLImageElement
      width: number
      height: number
    }
  | { kind: "rect"; width: number; height: number }
  | { kind: "dead" }

/** Offscreen rendered-height measurement for element drawables (SVGs):
 * the same CSS rule the DOM applies, so ratio-less images match. */
function renderedHeightOf(drawable: HTMLImageElement, width: number): number {
  const img = drawable
  img.style.position = "fixed"
  img.style.left = "-99999px"
  img.style.top = "0px"
  img.style.width = `${width}px`
  img.style.height = "auto"
  document.body.append(img)
  try {
    return img.getBoundingClientRect().height
  } finally {
    img.remove()
  }
}

async function prepareImage(
  box: ImageBox,
  mirrors: MirrorMap | null,
): Promise<PreparedImage> {
  const width = getImageRenderedWidth(box)
  const src = resolveImageUrl(box.src, mirrors)
  let readError: unknown = null
  try {
    const loaded = await loadImageDrawable(src)
    if (loaded.kind === "raster") {
      const { drawable } = loaded
      if (drawable.width > 0 && drawable.height > 0) {
        return {
          kind: "bitmap",
          drawable,
          width,
          height: (width * drawable.height) / drawable.width,
        }
      }
      throw new Error("Image has no natural size")
    }
    // Element drawable (SVG): measure the rendered rect instead of natural
    // ratio math — a dimensionless SVG's natural 300x150 is a default
    // object size, and the DOM renders it at the default object HEIGHT.
    const height = renderedHeightOf(loaded.drawable, width)
    if (height > 0) {
      return { kind: "bitmap", drawable: loaded.drawable, width, height }
    }
    throw new Error("Image renders no height")
  } catch (err) {
    // Not CORS-readable (or dead): fall through to the size probe.
    readError = err
  }
  try {
    const height = await probeRenderedHeight(box.src, width)
    console.warn(
      `Preview: image is not CORS-readable; drawing a placeholder at its rendered rect (${box.src})`,
      readError,
    )
    return { kind: "rect", width, height }
  } catch (err) {
    console.warn(
      `Preview: image failed to load; drawing nothing, like present mode (${box.src})`,
      err,
    )
    return { kind: "dead" }
  }
}

async function drawTextBox(ctx: CanvasRenderingContext2D, box: TextBox) {
  const style = window.getComputedStyle(document.documentElement)
  const font = `${box.italic ? "italic " : ""}${box.bold ? 600 : 400} ${box.fontSize}px ${style.fontFamily}`
  // The face must be loaded before measureText or wrapping uses a fallback.
  await document.fonts.load(font)
  ctx.font = font
  ctx.fillStyle = boxFillStyle(box.color)

  const contentWidth = TEXT_BOX_MAX_WIDTH - TEXT_BOX_PADDING_X * 2
  const lines = wrapText(ctx, box.text, contentWidth)
  const blockWidth = Math.max(...lines.map((line) => line.width), 1)

  ctx.textBaseline = "alphabetic"
  ctx.textAlign = box.align ?? "left"
  const left = box.x + TEXT_BOX_PADDING_X
  const anchorX =
    box.align === "center"
      ? left + blockWidth / 2
      : box.align === "right"
        ? left + blockWidth
        : left
  // CSS line-box model, so ink lands exactly where the DOM puts it: the
  // font box (ascent+descent) is centered in the line box via
  // half-leading, and the baseline sits `ascent` below the font box top.
  const metrics = ctx.measureText("M")
  const ascent = metrics.fontBoundingBoxAscent || box.fontSize * 0.8
  const descent = metrics.fontBoundingBoxDescent || box.fontSize * 0.25
  const lineHeight = box.fontSize * TEXT_BOX_LINE_HEIGHT
  const halfLeading = (lineHeight - (ascent + descent)) / 2
  lines.forEach((line, i) => {
    const baseline =
      box.y + TEXT_BOX_PADDING_Y + i * lineHeight + halfLeading + ascent
    if (line.text !== "") ctx.fillText(line.text, anchorX, baseline)
  })
}

async function drawSlideThumbnail(
  slide: Slide,
  mirrors: MirrorMap | null,
): Promise<Blob> {
  const canvas = document.createElement("canvas")
  canvas.width = PREVIEW_WIDTH
  canvas.height = PREVIEW_HEIGHT
  // alpha:false gives an opaque surface — the slide background paints the
  // whole canvas anyway, and the encoder never encodes transparency.
  const ctx = canvas.getContext("2d", { alpha: false })
  if (!ctx) throw new Error("No 2d context")

  // Images (avatars, mirrors) draw scaled: smooth them properly.
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = "high"

  ctx.scale(DRAW_SCALE, DRAW_SCALE)
  ctx.fillStyle = slideFillStyle(slide.background)
  ctx.fillRect(0, 0, SLIDE_LOGICAL_WIDTH, SLIDE_LOGICAL_HEIGHT)

  const boxes = [...slide.boxes].sort((a, b) => a.zIndex - b.zIndex)
  // Every image loads before anything draws: each box then paints at its
  // own z position in one pass, matching the DOM's paint order, and a slow
  // image cannot stall the boxes behind it.
  const images = new Map<string, PreparedImage>()
  await Promise.all(
    boxes.filter(isImageBox).map(async (box) => {
      images.set(box.id, await prepareImage(box, mirrors))
    }),
  )

  for (const box of boxes) {
    if (isImageBox(box)) {
      const prepared = images.get(box.id)
      // `dead` draws nothing, exactly like present mode's collapsed img.
      if (prepared?.kind === "bitmap") {
        ctx.drawImage(
          prepared.drawable,
          box.x,
          box.y,
          prepared.width,
          prepared.height,
        )
        if (prepared.drawable instanceof ImageBitmap) {
          prepared.drawable.close()
        }
      } else if (prepared?.kind === "rect") {
        ctx.fillStyle = resolveCssColor("var(--muted)") ?? "#e4e4e7"
        ctx.fillRect(box.x, box.y, prepared.width, prepared.height)
      }
    } else {
      await drawTextBox(ctx, box)
    }
  }

  const supportsWebp = canvas
    .toDataURL("image/webp")
    .startsWith("data:image/webp")
  const blob = await new Promise<Blob | null>((resolve) => {
    if (supportsWebp) canvas.toBlob(resolve, "image/webp", WEBP_QUALITY)
    else canvas.toBlob(resolve, "image/png")
  })
  if (!blob) throw new Error("toBlob returned nothing")
  return blob
}

// --- upload pipeline --------------------------------------------------------

interface FlightState {
  inFlight: boolean
  queued: PreviewRequest | null
}

const flights = new Map<string, FlightState>()

export interface PreviewRequest {
  presentationId: string
  slides: Slide[]
  /** Hash of the last successful preview; null means never generated. */
  currentHash: string | null
  /** Ready mirrors for the slides' image srcs, from the presentation GET. */
  mirrors: MirrorMap | null
  onStored: (result: { hash: string; lastModified: string }) => void
}

/**
 * Fire-and-forget entry point. Single-flight per presentation: while a
 * generation runs, at most one follow-up is queued, and it always carries
 * the newest state, so an older upload can never win.
 */
export function generatePresentationPreview(request: PreviewRequest) {
  let state = flights.get(request.presentationId)
  if (!state) {
    state = { inFlight: false, queued: null }
    flights.set(request.presentationId, state)
  }
  state.queued = request
  if (state.inFlight) return
  state.inFlight = true
  void runFlight(state)
}

async function runFlight(state: FlightState) {
  try {
    while (state.queued) {
      const request = state.queued
      state.queued = null
      // A preview failure must never surface: log and keep the old hash,
      // which retries on the next save.
      try {
        await generateOnce(request)
      } catch (err) {
        console.error(
          "Preview generation failed; keeping the previous preview",
          err,
        )
      }
    }
  } finally {
    state.inFlight = false
  }
}

async function generateOnce({
  presentationId,
  slides,
  currentHash,
  mirrors,
  onStored,
}: PreviewRequest) {
  const slide = slides[0]
  if (!slide) return

  // First-slide images without a ready mirror may have a fetch in flight
  // (the save that triggered this generation also triggered it). Poll for
  // a bounded ~10s so the thumbnail draws real pixels whenever the mirror
  // lands in time; anything still pending falls back per its state.
  const effectiveMirrors = await waitForPendingMirrors(slide, mirrors)

  const resolvedTheme = document.documentElement.classList.contains("dark")
    ? "dark"
    : "light"
  const fontFamily = window.getComputedStyle(
    document.documentElement,
  ).fontFamily
  // Mirror state is part of the hash: a thumbnail drawn from a mirror
  // differs from one drawn from the original URL, so a mirror landing
  // between saves regenerates the preview on the next save.
  const hash = await computePreviewHash({
    slide,
    mirrors: mirrorHashState(slide, effectiveMirrors),
    theme: resolvedTheme,
    fontFamily,
    aspect: SLIDE_ASPECT,
  })
  if (hash === currentHash) return

  const blob = await drawSlideThumbnail(slide, effectiveMirrors)
  if (blob.size > MAX_PREVIEW_BYTES) {
    console.warn(`Preview blob is ${blob.size} bytes; skipping upload`)
    return
  }
  const contentType = blob.type === "image/webp" ? "image/webp" : "image/png"

  const headers = await getAuthHeaders()
  const { data: upload, error: uploadError } = await api
    .presentations({ id: presentationId })
    .preview["upload-url"].post({ contentType, hash }, { headers })
  if (uploadError || !upload)
    throw new Error("Failed to mint preview upload URL")

  const put = await fetch(upload.uploadUrl, {
    method: "PUT",
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=31536000, immutable",
    },
    body: blob,
  })
  if (!put.ok) throw new Error(`Preview upload failed: HTTP ${put.status}`)

  const { data: confirmed, error: confirmError } = await api
    .presentations({ id: presentationId })
    .preview.confirm.post({ key: upload.key }, { headers })
  if (confirmError || !confirmed) throw new Error("Preview confirm failed")

  // The confirm bumped the row's last_modified (the DB trigger fires on
  // every update) and stored the new preview. Carry both into the client
  // caches so the dashboard card swaps its thumbnail live — mounted or
  // not — and nothing downstream mistakes our own bump for a remote
  // change. Best-effort: a signed-out session just skips it.
  storeConfirmedPreview({
    userId: await currentUserId(),
    presentationId,
    previewUrl: confirmed.previewUrl,
    lastModified: confirmed.last_modified,
    hash,
  })
  onStored({ hash, lastModified: confirmed.last_modified })
}

async function currentUserId(): Promise<string | null> {
  const {
    data: { session },
  } = await supabase.auth.getSession()
  return session?.user.id ?? null
}

function storeConfirmedPreview({
  userId,
  presentationId,
  previewUrl,
  lastModified,
  hash,
}: {
  userId: string | null
  presentationId: string
  previewUrl: string
  lastModified: string
  hash: string
}) {
  if (!userId) {
    console.warn("Preview confirmed without a session; skipping cache updates")
    return
  }
  // Dashboard list rows: the new presigned URL plus the confirm's bump.
  queryClient.setQueriesData<PresentationSummary[]>(
    { queryKey: ["presentations", userId] },
    (rows) =>
      rows?.map((row) =>
        row.public_id === presentationId
          ? { ...row, previewUrl, last_modified: lastModified }
          : row,
      ),
  )
  // The editor's single-get baseline: same treatment for the stored hash,
  // so a fresh editor session seeds the post-confirm state.
  queryClient.setQueriesData<{
    preview_hash: string | null
    last_modified: string
  }>({ queryKey: ["presentation", userId, presentationId] }, (old) =>
    old ? { ...old, preview_hash: hash, last_modified: lastModified } : old,
  )
}
