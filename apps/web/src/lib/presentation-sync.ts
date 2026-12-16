import type { PresentationSummary } from "@vss/shared"
import {
  clearPresentationConflict,
  getPresentationDirtyMeta,
  setPresentationConflict,
  setPresentationDirty,
} from "@/hooks/use-dirty-presentations"

export type PresentationSyncOutcome = "clean" | "skipped" | "conflict"

export interface PresentationsSyncSummary {
  /** Presentations without unsaved edits; cloud state is authoritative. */
  clean: number
  /** Presentations with unsaved edits, left untouched (cloud unchanged). */
  skipped: number
  /** Presentations whose cloud copy also changed since their last sync. */
  conflicts: number
  total: number
}

/**
 * Reconcile a presentation's session state with the authoritative cloud row.
 * Presentations with unsaved edits are never overwritten; they are flagged
 * as a conflict when cloud changed since their last sync point.
 */
function reconcilePresentation(
  presentation: PresentationSummary,
): PresentationSyncOutcome {
  const id = presentation.public_id

  if (!getPresentationDirtyMeta(id)) {
    clearPresentationConflict(id)
    return "clean"
  }

  // Unsaved edits: never overwritten. Flag a conflict when cloud changed
  // since the edits' last sync point.
  setPresentationDirty(id, true)
  const syncPoint = getPresentationDirtyMeta(id)?.lastModified ?? null
  const conflict =
    syncPoint !== null && syncPoint !== presentation.last_modified
  setPresentationConflict(id, conflict)
  return conflict ? "conflict" : "skipped"
}

export function reconcileLocalPresentations(
  presentations: PresentationSummary[],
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
