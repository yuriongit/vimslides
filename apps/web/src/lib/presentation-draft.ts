import type { PresentationDraft } from "@/components/services/presentations/canvas/vim-slides.types"
import { setPresentationSavedLocally } from "@/hooks/use-dirty-presentations"

/**
 * Local presentation copies persisted in localStorage. Drafts are the
 * editor's local copies; cloud stays authoritative and sync reconciles
 * drafts against it.
 *
 * Storage is a fixed pool shared by ALL drafts (the browser quota is per
 * origin, not per key): drafts consume {@link LOCAL_DRAFT_BUDGET_BYTES}
 * in total, re-saving a draft only pays the size delta, and once the pool
 * is exhausted nothing more is stored until drafts shrink or are removed.
 * There is no eviction: a denied draft simply is not saved locally.
 */
export const LOCAL_DRAFT_BUDGET_BYTES = 3.5 * 1024 * 1024

const DRAFT_KEY_PREFIX = "vimslides:draft:"

export const presentationDraftKey = (id: string): string =>
  `${DRAFT_KEY_PREFIX}${id}`

function jsonSize(json: string): number {
  return new Blob([json]).size
}

function listDraftIds(): string[] {
  if (typeof window === "undefined") return []
  const ids: string[] = []
  for (let i = 0; i < window.localStorage.length; i++) {
    const key = window.localStorage.key(i)
    if (key?.startsWith(DRAFT_KEY_PREFIX)) {
      ids.push(key.slice(DRAFT_KEY_PREFIX.length))
    }
  }
  return ids
}

/** Bytes of the fixed local-storage pool currently used by drafts. */
export function localDraftBudgetUsed(): number {
  let used = 0
  for (const id of listDraftIds()) {
    const raw = window.localStorage.getItem(presentationDraftKey(id))
    if (raw !== null) used += jsonSize(raw)
  }
  return used
}

export function readPresentationDraft(id: string): PresentationDraft | null {
  if (typeof window === "undefined") return null
  try {
    const raw = window.localStorage.getItem(presentationDraftKey(id))
    if (!raw) return null
    const parsed = JSON.parse(raw) as PresentationDraft
    if (!Array.isArray(parsed.slides) || parsed.slides.length === 0) {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

/**
 * Persists a draft into the shared pool, refusing when the pool (3.5 MB
 * total across all drafts) cannot fit it. Returns false when the draft was
 * not saved.
 */
export function writePresentationDraft(draft: PresentationDraft): boolean {
  try {
    const json = JSON.stringify(draft)
    const previous = window.localStorage.getItem(presentationDraftKey(draft.id))
    const replaced = previous === null ? 0 : jsonSize(previous)
    const delta = jsonSize(json) - replaced
    if (
      delta > 0
      && localDraftBudgetUsed() + delta > LOCAL_DRAFT_BUDGET_BYTES
    ) {
      // Denied: the pool has no room. Keep the previous copy if one exists.
      setPresentationSavedLocally(
        draft.id,
        readPresentationDraft(draft.id) !== null,
      )
      return false
    }
    window.localStorage.setItem(presentationDraftKey(draft.id), json)
    setPresentationSavedLocally(draft.id, true)
    return true
  } catch {
    setPresentationSavedLocally(
      draft.id,
      readPresentationDraft(draft.id) !== null,
    )
    return false
  }
}

export function removePresentationDraft(id: string): void {
  try {
    window.localStorage.removeItem(presentationDraftKey(id))
  } catch {}
  setPresentationSavedLocally(id, false)
}

// Hydrate the "saved locally" indicators from storage on startup.
if (typeof window !== "undefined") {
  for (const id of listDraftIds()) {
    setPresentationSavedLocally(id, true)
  }
}
