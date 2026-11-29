import type { PresentationDraft } from "@/components/services/presentations/canvas/vim-slides.types"

/**
 * Local presentation copies persisted in localStorage. Drafts are the
 * editor's local copies; cloud stays authoritative and sync reconciles
 * drafts against it.
 */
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

export function writePresentationDraft(draft: PresentationDraft): void {
  try {
    window.localStorage.setItem(
      presentationDraftKey(draft.id),
      JSON.stringify(draft),
    )
  } catch {}
}

export function removePresentationDraft(id: string): void {
  try {
    window.localStorage.removeItem(presentationDraftKey(id))
  } catch {}
}
