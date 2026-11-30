import type { Presentation } from "@vss/shared"
import { useEffect, useState } from "react"
import {
  normalizeSlides,
  type Slide,
} from "@/components/services/presentations/canvas/vim-slides.types"
import { readPresentationDraft } from "@/lib/presentation-draft"

export interface LocalCopyStatus {
  /** A saved local copy (`:wl` draft) exists on this device. */
  savedLocally: boolean
  /** The local copy and the cloud row diverge (unwritten changes). */
  dirty: boolean
  /**
   * Both copies moved since the draft's cloud sync point: writing either
   * direction loses work. Resolvable only by the user (conflict dialog).
   */
  conflict: boolean
}

const IDLE_STATUS: LocalCopyStatus = {
  savedLocally: false,
  dirty: false,
  conflict: false,
}

// Cache per cloud-row identity: rows are immutable snapshots from the query,
// so each fetched row is compared against its draft exactly once.
const statusCache = new WeakMap<Presentation, LocalCopyStatus>()

const slidesEqual = (a: Slide[], b: Slide[]) =>
  JSON.stringify(normalizeSlides(a)) === JSON.stringify(normalizeSlides(b))

function computeLocalCopyStatus(presentation: Presentation): LocalCopyStatus {
  const draft = readPresentationDraft(presentation.public_id)
  if (!draft) return IDLE_STATUS
  const cloudSlides = Array.isArray(presentation.slides)
    ? (presentation.slides as unknown as Slide[])
    : []
  const dirty = !slidesEqual(draft.slides, cloudSlides)
  const conflict =
    dirty
    && typeof draft.lastModified === "string"
    && draft.lastModified !== presentation.last_modified
  return { savedLocally: true, dirty, conflict }
}

export function getPresentationLocalCopy(
  presentation: Presentation,
): LocalCopyStatus {
  let status = statusCache.get(presentation)
  if (!status) {
    status = computeLocalCopyStatus(presentation)
    statusCache.set(presentation, status)
  }
  return status
}

/**
 * Derives a presentation's local-copy status from its persisted `:wl` draft
 * and the cloud row. Both inputs are durable, so the status survives page
 * refreshes without an explicit sync.
 */
export function usePresentationLocalCopy(
  presentation: Presentation,
): LocalCopyStatus {
  // State (not the WeakMap alone) keeps subscribers reactive when the query
  // hands over a fresh row.
  const [status, setStatus] = useState(() =>
    getPresentationLocalCopy(presentation),
  )
  useEffect(() => {
    setStatus(getPresentationLocalCopy(presentation))
  }, [presentation])
  return status
}
