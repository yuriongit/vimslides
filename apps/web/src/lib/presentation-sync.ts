import type { Presentation } from "@vss/shared"
import {
  clearPresentationConflict,
  getPresentationDirtyMeta,
  setPresentationConflict,
  setPresentationDirty,
} from "@/hooks/use-dirty-presentations"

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

/**
 * Reconcile one presentation's local copy with the authoritative cloud row.
 * Clean presentations adopt cloud state; dirty local copies are never
 * overwritten and are flagged as a conflict when cloud changed since the
 * local copy's last sync.
 */
function reconcilePresentation(
  presentation: Presentation,
): PresentationSyncOutcome {
  const id = presentation.public_id

  if (!getPresentationDirtyMeta(id)) {
    clearPresentationConflict(id)
    return "clean"
  }

  // Dirty local copy: never overwritten. Flag a conflict when cloud changed
  // since the copy's last sync point.
  setPresentationDirty(id, true)
  const syncPoint = getPresentationDirtyMeta(id)?.lastModified ?? null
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
