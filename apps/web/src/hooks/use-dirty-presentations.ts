import { useSyncExternalStore } from "react"

/**
 * Per-presentation sync state shared between the editor (writer) and the
 * presentations list (reader):
 * - dirty: local edits differ from the last synced/saved cloud state.
 * - conflict: dirty local copy whose cloud copy also changed since the
 *   local copy's last sync.
 *
 * Dirty entries carry the cloud sync point (`last_modified`) the edits are
 * based on, so sync can detect conflicts.
 */
type Listener = () => void

interface DirtyMeta {
  lastModified: string | null
}

const dirtyEntries = new Map<string, DirtyMeta>()
const conflictIds = new Set<string>()
const listeners = new Set<Listener>()

function emit() {
  for (const listener of listeners) listener()
}

export function setPresentationDirty(
  id: string,
  dirty: boolean,
  meta?: DirtyMeta,
) {
  const has = dirtyEntries.has(id)
  if (has === dirty && !dirty) return
  if (dirty) {
    dirtyEntries.set(id, {
      lastModified:
        meta?.lastModified ?? dirtyEntries.get(id)?.lastModified ?? null,
    })
  } else {
    dirtyEntries.delete(id)
    conflictIds.delete(id)
  }
  emit()
}

export function isPresentationDirty(id: string): boolean {
  return dirtyEntries.has(id)
}

export function getPresentationDirtyMeta(id: string): DirtyMeta | null {
  return dirtyEntries.get(id) ?? null
}

export function clearPresentationDirty(id: string) {
  setPresentationDirty(id, false)
}

export function setPresentationConflict(id: string, conflict: boolean) {
  if (conflictIds.has(id) === conflict) return
  if (conflict) {
    conflictIds.add(id)
  } else {
    conflictIds.delete(id)
  }
  emit()
}

export function isPresentationConflict(id: string): boolean {
  return conflictIds.has(id)
}

export function clearPresentationConflict(id: string) {
  setPresentationConflict(id, false)
}

/** Wipes all per-presentation sync state (used on sign-out). */
export function clearAllPresentationState() {
  if (dirtyEntries.size === 0 && conflictIds.size === 0) return
  dirtyEntries.clear()
  conflictIds.clear()
  emit()
}

function subscribe(onStoreChange: () => void) {
  listeners.add(onStoreChange)
  return () => {
    listeners.delete(onStoreChange)
  }
}

export function usePresentationDirty(id: string): boolean {
  return useSyncExternalStore(
    subscribe,
    () => dirtyEntries.has(id),
    () => false,
  )
}

export function usePresentationConflict(id: string): boolean {
  return useSyncExternalStore(
    subscribe,
    () => conflictIds.has(id),
    () => false,
  )
}
