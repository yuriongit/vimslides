import type { Slide } from "@/components/services/presentations/canvas/vim-slides.types"

/**
 * Serializes a presentation to the exact JSON structure stored in the
 * database `slides` column (the `Slide[]` array) and downloads it as
 * `<presentation name>.json`. No cloud call; the presentation stays dirty
 * relative to cloud.
 */
export function downloadPresentationSlides(
  title: string,
  slides: Slide[],
): string | null {
  try {
    const json = JSON.stringify(slides, null, 2)
    const blob = new Blob([json], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement("a")
    anchor.href = url
    anchor.download = `${presentationExportFileName(title)}.json`
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 0)
    return anchor.download
  } catch {
    return null
  }
}

/** Filesystem-safe version of the presentation title. */
export function presentationExportFileName(title: string): string {
  const safe = title
    .trim()
    .replace(/[/\\:*?"<>|]+/g, "-")
    .replace(/\s+/g, " ")
    .slice(0, 100)
    .trim()
  return safe.length > 0 ? safe : "presentation"
}
