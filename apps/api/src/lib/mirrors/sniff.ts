/**
 * Content allowlist for mirrored images, decided by magic bytes only —
 * never by file extension or the remote Content-Type (both lie). The
 * fetcher stores bytes verbatim; this module only identifies what the
 * bytes are and whether they are safe to keep.
 */

export type SniffedImage = {
  mime:
    | "image/png"
    | "image/jpeg"
    | "image/gif"
    | "image/webp"
    | "image/svg+xml"
  ext: "png" | "jpg" | "gif" | "webp" | "svg"
  /** SVGs get a tighter size cap and dangerous-markup checks. */
  raster: boolean
}

export const RASTER_MAX_BYTES = 10 * 1024 * 1024
export const SVG_MAX_BYTES = 1024 * 1024
/** Bytes needed before an unidentifiable stream is declared wrong-type. */
export const SNIFF_WINDOW_BYTES = 64 * 1024

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const GIF_MAGICS = ["GIF87a", "GIF89a"]

function startsWithAscii(bytes: Uint8Array, text: string): boolean {
  if (bytes.length < text.length) return false
  for (let i = 0; i < text.length; i++) {
    if (bytes[i] !== text.charCodeAt(i)) return false
  }
  return true
}

/**
 * SVG detection: text whose root element is `<svg` — after an optional
 * BOM, whitespace, XML declaration, and comments. A DOCTYPE before the
 * root means the root is not `<svg`, so such files fail detection (and any
 * DOCTYPE/ENTITY anywhere is rejected separately before storing).
 */
export function looksLikeSvg(text: string): boolean {
  let i = 0
  // BOM + whitespace
  if (text.charCodeAt(0) === 0xfeff) i = 1
  const skipWhitespace = () => {
    while (i < text.length && /\s/.test(text[i] ?? "")) i++
  }
  skipWhitespace()
  // XML declaration
  if (text.startsWith("<?", i)) {
    const end = text.indexOf("?>", i)
    if (end === -1) return false
    i = end + 2
    skipWhitespace()
  }
  // Comments
  while (text.startsWith("<!--", i)) {
    const end = text.indexOf("-->", i)
    if (end === -1) return false
    i = end + 3
    skipWhitespace()
  }
  if (!text.startsWith("<svg", i)) return false
  const after = text[i + 4] ?? ""
  return after === "" || /[\s>/]/.test(after)
}

/**
 * Full SVG safety check over the complete (cap-limited) text: root must
 * be `<svg`, and DOCTYPE/ENTITY declarations are rejected — they are the
 * XML external-entity vector. Mirrored SVGs are only ever referenced via
 * `<img>`/canvas, never inlined, but they are still not worth trusting
 * with a parser quirk.
 */
export function isSafeSvg(text: string): boolean {
  if (/<!DOCTYPE/i.test(text) || /<!ENTITY/i.test(text)) return false
  return looksLikeSvg(text)
}

function decodeUtf8Loose(bytes: Uint8Array): string {
  try {
    const decoder = new TextDecoder("utf-8", { fatal: false })
    return decoder.decode(bytes)
  } catch {
    return ""
  }
}

/**
 * Identify a stream from its leading bytes. Returns null when the bytes
 * so far match nothing — callers decide whether more bytes might help.
 */
export function sniffImage(bytes: Uint8Array): SniffedImage | null {
  let matches = true
  for (let i = 0; i < PNG_MAGIC.length; i++) {
    if (bytes[i] !== PNG_MAGIC[i]) {
      matches = false
      break
    }
  }
  if (bytes.length >= 8 && matches) {
    return { mime: "image/png", ext: "png", raster: true }
  }
  if (
    bytes.length >= 3
    && bytes[0] === 0xff
    && bytes[1] === 0xd8
    && bytes[2] === 0xff
  ) {
    return { mime: "image/jpeg", ext: "jpg", raster: true }
  }
  for (const magic of GIF_MAGICS) {
    if (startsWithAscii(bytes, magic)) {
      return { mime: "image/gif", ext: "gif", raster: true }
    }
  }
  if (
    bytes.length >= 12
    && startsWithAscii(bytes, "RIFF")
    && startsWithAscii(bytes.subarray(8), "WEBP")
  ) {
    return { mime: "image/webp", ext: "webp", raster: true }
  }
  // SVG has no magic number: it is text. Decode and check the root.
  const text = decodeUtf8Loose(bytes)
  if (looksLikeSvg(text)) {
    return { mime: "image/svg+xml", ext: "svg", raster: false }
  }
  return null
}
