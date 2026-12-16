/**
 * Slide layout constants shared by the DOM slide renderer
 * (`StaticSlideBox` in the canvas module) and the canvas thumbnail renderer
 * (`lib/preview-thumbnail.ts`), so present, print, and previews cannot
 * drift apart. Values are in logical slide units (960x540).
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
