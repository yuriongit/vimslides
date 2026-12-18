/**
 * Slide layout constants shared by the DOM slide renderer
 * (`StaticSlideBox` in the canvas module) and the canvas thumbnail renderer
 * (`lib/preview-thumbnail.ts`), so present, print, and previews cannot
 * drift apart. Values are in logical slide units (960x540). The text-box
 * layout function below mirrors StaticSlideBox's CSS layout; keep both
 * sides in sync (scripts/verify-preview-text-layout.py checks it).
 */

export const SLIDE_LOGICAL_WIDTH = 960
export const SLIDE_LOGICAL_HEIGHT = 540
export const SLIDE_ASPECT = `${SLIDE_LOGICAL_WIDTH}:${SLIDE_LOGICAL_HEIGHT}`

/** Text box chrome: the editor box's px-2 py-1 padding and max-w-205 cap. */
export const TEXT_BOX_PADDING_X = 8
export const TEXT_BOX_PADDING_Y = 4
export const TEXT_BOX_MAX_WIDTH = 820
/** leading-snug. */
export const TEXT_BOX_LINE_HEIGHT = 1.375

/** Hex values written before colors were theme-aware; they read as
 * foreground, not literal black. Shared by both renderers. */
const LEGACY_DARK_HEX = new Set(["#09090b", "#000000", "#000", "black"])

export function resolveAdaptiveColor(color?: string): string {
  if (!color) return "text-foreground"
  if (LEGACY_DARK_HEX.has(color.trim().toLowerCase())) {
    return "text-foreground"
  }
  return color
}

// --- text box layout --------------------------------------------------------
// StaticSlideBox is an absolutely positioned block with no width: CSS sizes
// it by shrink-to-fit — min(max(min-content, available), max-content),
// capped by max-width — and wraps its lines at the resulting content-box
// width, centering or right-aligning each line in that full width. The DOM
// gets all of this from CSS; the canvas renderer cannot ask CSS, so the
// formula lives here beside the constants it uses, and
// scripts/verify-preview-text-layout.py checks the two against each other
// in a real browser so they cannot drift apart silently.
//
// measured in real slides: available space for an absolutely positioned box
// at left x is the containing block width minus x (margins are zero). The
// editor and present slides carry a 1px border (border-box 960 → padding
// box 958) while print pages do not; this models the borderless 960 — the
// 2-logical-px difference only exists where available space binds and is
// within the comparison tolerance. min-content is the widest word
// (overflow-wrap: break-word does not shrink min-content); max-content is
// the widest forced-break segment (white-space: pre-wrap honors \n).
// Hangable trailing spaces at a soft wrap are excluded from intrinsic
// widths, exactly like the line fragments the DOM paints.

export type SlideTextAlign = "left" | "center" | "right"

/** What the caller measures with; the canvas supplies `measureText`, the
 * layout check supplies the same, so both sides use one font reality. */
export interface TextMeasurer {
  /** Advance width of `text` at the box's resolved font. */
  width(text: string): number
  /** Font bounding box at the box's resolved font. */
  metrics(): { ascent: number; descent: number }
}

export interface TextBoxGeometry {
  x: number
  y: number
  text: string
  fontSize: number
  align?: SlideTextAlign
}

export interface LaidOutTextBox {
  /** Shrink-to-fit content-box width the lines wrap and align in. */
  contentWidth: number
  /** Wrapped lines in paint order; `width` is the advance width. */
  lines: { text: string; width: number }[]
  /** x for fillText under the box's text-align. */
  anchorX: number
  /** Per-line alphabetic baseline y (logical slide units). */
  baselines: number[]
  /** Line box height and leading, for consumers that draw line boxes. */
  lineHeight: number
  halfLeading: number
  ascent: number
  descent: number
}

/**
 * Lay out a slide text box exactly as CSS lays out StaticSlideBox.
 * `measure` must already reflect the box's final font (family, weight,
 * style, size) — the canvas sets ctx.font first for that reason.
 */
export function layoutSlideTextBox(
  box: TextBoxGeometry,
  measure: TextMeasurer,
): LaidOutTextBox {
  const segments = box.text.split("\n")
  const words = segments.flatMap((segment) =>
    segment.split(" ").filter((word) => word !== ""),
  )
  const maxContent = Math.max(
    ...segments.map((segment) => measure.width(segment)),
    0,
  )
  const minContent = Math.max(...words.map((word) => measure.width(word)), 0)

  // CSS 2.1 §10.3.7 shrink-to-fit on the BOX: intrinsic widths include the
  // horizontal padding, available space is the containing block minus x,
  // and max-width caps the box width. In text units that collapses to:
  // clamp the content width between min-content and max-content, then cap
  // at the max-width minus padding.
  const availableText = Math.max(
    SLIDE_LOGICAL_WIDTH - box.x - TEXT_BOX_PADDING_X * 2,
    0,
  )
  const maxByText = TEXT_BOX_MAX_WIDTH - TEXT_BOX_PADDING_X * 2
  const usedText = Math.min(
    Math.max(minContent, availableText),
    maxContent,
    maxByText,
  )
  const contentWidth = Math.max(usedText, 0)

  const lines = wrapPreWrapText(measure, box.text, contentWidth)
  const left = box.x + TEXT_BOX_PADDING_X
  const align = box.align ?? "left"
  const anchorX =
    align === "center"
      ? left + contentWidth / 2
      : align === "right"
        ? left + contentWidth
        : left

  const { ascent, descent } = measure.metrics()
  const lineHeight = box.fontSize * TEXT_BOX_LINE_HEIGHT
  const halfLeading = (lineHeight - (ascent + descent)) / 2
  const baselines = lines.map(
    (_, i) =>
      box.y + TEXT_BOX_PADDING_Y + i * lineHeight + halfLeading + ascent,
  )
  return {
    contentWidth,
    lines,
    anchorX,
    baselines,
    lineHeight,
    halfLeading,
    ascent,
    descent,
  }
}

/**
 * Soft-wrap `text` at `maxWidth` under pre-wrap + break-word rules:
 * break at spaces (the space before a break hangs, so it leaves the line),
 * and hard-break a word that cannot fit a line alone, like break-word.
 * Runs of spaces collapse to one — invisible at thumbnail size, and the
 * only fidelity trade in this layout.
 */
function wrapPreWrapText(
  measure: TextMeasurer,
  text: string,
  maxWidth: number,
): { text: string; width: number }[] {
  const lines: { text: string; width: number }[] = []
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
      let width = measure.width(token)
      if (current !== "" && currentWidth + width > maxWidth) {
        flush()
        width = measure.width(word)
        current = word
        currentWidth = width
      } else {
        current += token
        currentWidth += width
      }
      // A single word wider than the box hard-breaks like break-word.
      while (currentWidth > maxWidth && current.length > 1) {
        let cut = current.length - 1
        while (cut > 1 && measure.width(current.slice(0, cut)) > maxWidth) {
          cut--
        }
        const head = current.slice(0, cut)
        lines.push({ text: head, width: measure.width(head) })
        current = current.slice(cut)
        currentWidth = measure.width(current)
      }
    }
    flush()
  }
  return lines
}
