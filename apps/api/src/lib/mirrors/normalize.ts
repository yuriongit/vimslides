import { createHash } from "node:crypto"

/**
 * Canonical form used for mirror identity: lowercase scheme/host, default
 * ports stripped, fragment dropped (it never changes the fetched resource).
 * Query strings are preserved as-is — different queries are different
 * resources.
 */
export function normalizeImageUrl(raw: string): string | null {
  let url: URL
  try {
    url = new URL(raw.trim())
  } catch {
    return null
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null
  if (url.username !== "" || url.password !== "") return null
  url.hash = ""
  url.hostname = url.hostname.toLowerCase()
  if (
    (url.protocol === "http:" && url.port === "80")
    || (url.protocol === "https:" && url.port === "443")
  ) {
    url.port = ""
  }
  return url.toString()
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex")
}

/** Stable object key: `mirrors/{urlHash}.{ext}` — ext from the sniffed type. */
export function mirrorKey(urlHash: string, ext: string): string {
  return `mirrors/${urlHash}.${ext}`
}

/**
 * Image box srcs of a slides array, keyed by the RAW stored string (the
 * strings renderers look up) with the normalized form as the value (mirror
 * identity). Invalid srcs are skipped — the save schema already rejects
 * them, this is defense in depth.
 */
export function collectImageUrls(
  slides: ReadonlyArray<{ boxes?: ReadonlyArray<Record<string, unknown>> }>,
): Map<string, string> {
  const urls = new Map<string, string>()
  for (const slide of slides) {
    for (const box of slide.boxes ?? []) {
      if (typeof box.src !== "string") continue
      if (urls.has(box.src)) continue
      const normalized = normalizeImageUrl(box.src)
      if (normalized) urls.set(box.src, normalized)
    }
  }
  return urls
}

/** URLs under our own public bucket prefix never need mirroring. */
export function isOwnAssetUrl(url: string): boolean {
  const publicUrl = process.env.S3_PUBLIC_URL
  return publicUrl !== undefined && url.startsWith(`${publicUrl}/`)
}
