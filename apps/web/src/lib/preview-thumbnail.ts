import {
  getImageRenderedWidth,
  type ImageBox,
  isImageBox,
  type Slide,
  type TextBox,
} from "@/components/services/presentations/canvas/vim-slides.types"
import { getAuthHeaders } from "@/lib/auth/get-auth-headers"
import { api } from "@/lib/clients/api/api.client"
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
export const RENDERER_VERSION = 1

const PREVIEW_WIDTH = 640
const PREVIEW_HEIGHT = 360
const DRAW_SCALE = PREVIEW_WIDTH / SLIDE_LOGICAL_WIDTH
const WEBP_QUALITY = 0.8
/** Presigned uploads cannot enforce size; the client guards it instead. */
const MAX_PREVIEW_BYTES = 200 * 1024

export interface PreviewHashInput {
  slide: Slide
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

async function loadImageBitmap(url: string) {
  // fetch (not <img>) so a missing CORS header can never taint the canvas;
  // failures become placeholder rectangles instead of broken thumbnails.
  const res = await fetch(url, { mode: "cors" })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return await createImageBitmap(await res.blob())
}

function drawPlaceholderImage(ctx: CanvasRenderingContext2D, box: ImageBox) {
  const width = getImageRenderedWidth(box)
  const height = box.height ?? width * 0.625
  ctx.fillStyle = resolveCssColor("var(--muted)") ?? "#e4e4e7"
  ctx.fillRect(box.x, box.y, width, height)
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

  ctx.textBaseline = "top"
  ctx.textAlign = box.align ?? "left"
  const left = box.x + TEXT_BOX_PADDING_X
  const anchorX =
    box.align === "center"
      ? left + blockWidth / 2
      : box.align === "right"
        ? left + blockWidth
        : left
  const lineHeight = box.fontSize * TEXT_BOX_LINE_HEIGHT
  lines.forEach((line, i) => {
    const y = box.y + TEXT_BOX_PADDING_Y + i * lineHeight
    if (line.text !== "") ctx.fillText(line.text, anchorX, y)
  })
}

async function drawSlideThumbnail(slide: Slide): Promise<Blob> {
  const canvas = document.createElement("canvas")
  canvas.width = PREVIEW_WIDTH
  canvas.height = PREVIEW_HEIGHT
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("No 2d context")

  ctx.scale(DRAW_SCALE, DRAW_SCALE)
  ctx.fillStyle = slideFillStyle(slide.background)
  ctx.fillRect(0, 0, SLIDE_LOGICAL_WIDTH, SLIDE_LOGICAL_HEIGHT)

  const boxes = [...slide.boxes].sort((a, b) => a.zIndex - b.zIndex)
  for (const box of boxes) {
    if (isImageBox(box)) {
      try {
        const bitmap = await loadImageBitmap(box.src)
        const width = getImageRenderedWidth(box)
        ctx.drawImage(
          bitmap,
          box.x,
          box.y,
          width,
          (width * bitmap.height) / bitmap.width,
        )
        bitmap.close()
      } catch (err) {
        console.warn(
          `Preview: image failed to load, drawing placeholder (${box.src})`,
          err,
        )
        drawPlaceholderImage(ctx, box)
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
  onStored: (hash: string) => void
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
  onStored,
}: PreviewRequest) {
  const slide = slides[0]
  if (!slide) return

  const resolvedTheme = document.documentElement.classList.contains("dark")
    ? "dark"
    : "light"
  const fontFamily = window.getComputedStyle(
    document.documentElement,
  ).fontFamily
  const hash = await computePreviewHash({
    slide,
    theme: resolvedTheme,
    fontFamily,
    aspect: SLIDE_ASPECT,
  })
  if (hash === currentHash) return

  const blob = await drawSlideThumbnail(slide)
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

  const { error: confirmError } = await api
    .presentations({ id: presentationId })
    .preview.confirm.post(
      { key: upload.key },
      { headers: await getAuthHeaders() },
    )
  if (confirmError) throw new Error("Preview confirm failed")

  onStored(hash)
}
