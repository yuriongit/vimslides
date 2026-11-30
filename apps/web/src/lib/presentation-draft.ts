import type { PresentationDraft } from "@/components/services/presentations/canvas/vim-slides.types"

/**
 * Local presentation copies persisted in localStorage. Drafts are the
 * editor's local copies; cloud stays authoritative and sync reconciles
 * drafts against it. Presentations over {@link MAX_LOCAL_DRAFT_BYTES} are
 * never persisted (browser quota is ~5 MB).
 */
export const MAX_LOCAL_DRAFT_BYTES = 4 * 1024 * 1024

export const presentationDraftKey = (id: string): string =>
  `vimslides:draft:${id}`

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
 * Persists a draft, refusing presentations at or over the local-storage size
 * limit. Returns false when the draft was not saved.
 */
export function writePresentationDraft(draft: PresentationDraft): boolean {
  try {
    const json = JSON.stringify(draft)
    if (new Blob([json]).size >= MAX_LOCAL_DRAFT_BYTES) return false
    window.localStorage.setItem(presentationDraftKey(draft.id), json)
    return true
  } catch {
    return false
  }
}

export function removePresentationDraft(id: string): void {
  try {
    window.localStorage.removeItem(presentationDraftKey(id))
  } catch {}
}
