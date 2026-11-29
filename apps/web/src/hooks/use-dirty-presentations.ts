import { useSyncExternalStore } from "react"

/**
 * Tracks which presentations have local edits that differ from their last
 * synced/saved cloud state. Registry is per presentation id and shared
 * between the editor (writer) and the presentations list (reader).
 */
type Listener = () => void

const dirtyIds = new Set<string>()
const listeners = new Set<Listener>()

function emit() {
  for (const listener of listeners) listener()
}

export function setPresentationDirty(id: string, dirty: boolean) {
  if (dirtyIds.has(id) === dirty) return
  if (dirty) {
    dirtyIds.add(id)
  } else {
    dirtyIds.delete(id)
  }
  emit()
}

export function isPresentationDirty(id: string): boolean {
  return dirtyIds.has(id)
}

export function clearPresentationDirty(id: string) {
  setPresentationDirty(id, false)
}

export function usePresentationDirty(id: string): boolean {
  return useSyncExternalStore(
    (onStoreChange) => {
      listeners.add(onStoreChange)
      return () => listeners.delete(onStoreChange)
    },
    () => dirtyIds.has(id),
    () => false,
  )
}
