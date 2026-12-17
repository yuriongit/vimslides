/**
 * Slide image mirrors: the presentation GET returns a map of original URL
 * to presigned mirror URL for ready mirrors, and every renderer (editor
 * boxes, present/print, filmstrip, preview canvas) resolves image srcs
 * through it, falling back to the original URL for anything absent —
 * pending, failed, or already ours.
 */
export type MirrorMap = Record<string, string>

const EMPTY_MIRRORS: MirrorMap = {}

export function resolveImageUrl(
  src: string,
  mirrors: MirrorMap | null,
): string {
  return mirrors?.[src] ?? src
}

export function isMirroredSrc(src: string, mirrors: MirrorMap | null): boolean {
  return mirrors?.[src] !== undefined
}

export function emptyMirrors(): MirrorMap {
  return EMPTY_MIRRORS
}
