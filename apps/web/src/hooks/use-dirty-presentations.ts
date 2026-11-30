import { useSyncExternalStore } from "react"

/**
 * Per-presentation sync state shared between the editor (writer) and the
 * presentations list (reader):
 * - dirty: local edits differ from the last synced/saved cloud state.
 * - conflict: dirty local copy whose cloud copy also changed since the
 *   local copy's last sync.
 *
 * Dirty entries carry the cloud sync point (`last_modified`) the local
 * edits are based on, so sync can detect conflicts. Local copies live
 * only in memory: leaving the editor drops them.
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
  const has = conflictIds.has(id)
  if (has === conflict) return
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

const savedLocallyIds = new Set<string>()

export function setPresentationSavedLocally(id: string, saved: boolean) {
  if (savedLocallyIds.has(id) === saved) return
  if (saved) {
    savedLocallyIds.add(id)
  } else {
    savedLocallyIds.delete(id)
  }
  emit()
}

export function isPresentationSavedLocally(id: string): boolean {
  return savedLocallyIds.has(id)
}

export function usePresentationSavedLocally(id: string): boolean {
  return useSyncExternalStore(
    subscribe,
    () => savedLocallyIds.has(id),
    () => false,
  )
}

function subscribe(onStoreChange: () => void) {
  listeners.add(onStoreChange)
  return () => listeners.delete(onStoreChange)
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
