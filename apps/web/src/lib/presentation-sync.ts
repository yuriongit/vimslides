import type { Presentation } from "@vss/shared"
import {
  normalizeSlides,
  type Slide,
} from "@/components/services/presentations/canvas/vim-slides.types"
import {
  clearPresentationConflict,
  clearPresentationDirty,
  getPresentationDirtyMeta,
  isPresentationDirty,
  setPresentationConflict,
  setPresentationDirty,
} from "@/hooks/use-dirty-presentations"
import {
  readPresentationDraft,
  removePresentationDraft,
} from "@/lib/presentation-draft"

export type PresentationSyncOutcome = "clean" | "skipped" | "conflict"

export interface PresentationsSyncSummary {
  /** Presentations without local edits; cloud state is authoritative. */
  clean: number
  /** Dirty local copies left untouched (cloud unchanged since their sync). */
  skipped: number
  /** Dirty local copies whose cloud copy also changed since their sync. */
  conflicts: number
  total: number
}

const slidesEqual = (a: Slide[], b: Slide[]) =>
  JSON.stringify(normalizeSlides(a)) === JSON.stringify(normalizeSlides(b))

/**
 * Reconcile one presentation's local copy (persisted draft or the live
 * editor's in-memory state) with the authoritative cloud row. Clean local
 * copies are overwritten by cloud; dirty local copies are never overwritten
 * and are flagged as a conflict when cloud changed since the local copy's
 * last sync.
 */
function reconcilePresentation(
  presentation: Presentation,
): PresentationSyncOutcome {
  const id = presentation.public_id
  const draft = readPresentationDraft(id)
  const registryDirty = isPresentationDirty(id)

  if (!draft && !registryDirty) {
    clearPresentationConflict(id)
    return "clean"
  }

  const cloudSlides = Array.isArray(presentation.slides)
    ? (presentation.slides as unknown as Slide[])
    : []
  const draftDiffers = draft !== null && !slidesEqual(draft.slides, cloudSlides)

  if (!draftDiffers && !registryDirty) {
    // Clean local copy: cloud is authoritative and overwrites it.
    removePresentationDraft(id)
    clearPresentationDirty(id)
    clearPresentationConflict(id)
    return "clean"
  }

  // Dirty local copy: never overwritten. Flag a conflict when cloud changed
  // since the copy's last sync point.
  setPresentationDirty(id, true)
  const syncPoint =
    draft?.lastModified ?? getPresentationDirtyMeta(id)?.lastModified ?? null
  const conflict =
    syncPoint !== null && syncPoint !== presentation.last_modified
  setPresentationConflict(id, conflict)
  return conflict ? "conflict" : "skipped"
}

export function reconcileLocalPresentations(
  presentations: Presentation[],
): PresentationsSyncSummary {
  const summary: PresentationsSyncSummary = {
    clean: 0,
    skipped: 0,
    conflicts: 0,
    total: presentations.length,
  }
  for (const presentation of presentations) {
    const outcome = reconcilePresentation(presentation)
    if (outcome === "clean") summary.clean++
    else if (outcome === "conflict") summary.conflicts++
    else summary.skipped++
  }
  return summary
}
