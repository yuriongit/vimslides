import { useSyncExternalStore } from "react"

/**
 * Per-presentation sync state shared between the editor (writer) and the
 * presentations list (reader):
 * - dirty: local edits differ from the last synced/saved cloud state.
 * - conflict: dirty local copy whose cloud copy also changed since the
 *   local copy's last sync.
 */
type Listener = () => void

const dirtyIds = new Set<string>()
const conflictIds = new Set<string>()
const listeners = new Set<Listener>()

function emit() {
  for (const listener of listeners) listener()
}

function setIn(id: string, value: boolean, ids: Set<string>) {
  if (ids.has(id) === value) return
  if (value) {
    ids.add(id)
  } else {
    ids.delete(id)
  }
  emit()
}

export function setPresentationDirty(id: string, dirty: boolean) {
  setIn(id, dirty, dirtyIds)
}

export function isPresentationDirty(id: string): boolean {
  return dirtyIds.has(id)
}

export function clearPresentationDirty(id: string) {
  setPresentationDirty(id, false)
}

export function setPresentationConflict(id: string, conflict: boolean) {
  setIn(id, conflict, conflictIds)
}

export function isPresentationConflict(id: string): boolean {
  return conflictIds.has(id)
}

export function clearPresentationConflict(id: string) {
  setPresentationConflict(id, false)
}

function subscribe(onStoreChange: () => void) {
  listeners.add(onStoreChange)
  return () => listeners.delete(onStoreChange)
}

export function usePresentationDirty(id: string): boolean {
  return useSyncExternalStore(
    subscribe,
    () => dirtyIds.has(id),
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
