/**
 * Sign-up → first-sign-in handoff for onboarding names. When email
 * confirmation is required, sign-up yields no session, so the validated
 * names cannot be submitted yet: they are stashed (scoped to the sign-up
 * email) and the authenticated layout submits them exactly once via the
 * onboarding upsert, then clears the stash. Existing users never have a
 * stash and see no gate.
 */
const STORAGE_KEY = "vss:pending-profile-names"

export interface PendingProfileNames {
  email: string
  first_name: string
  last_name: string
}

export function savePendingProfileNames(names: PendingProfileNames): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(names))
  } catch {
    // Storage unavailable: the user sets names in settings later.
  }
}

/**
 * Returns and clears the stash when it belongs to the given account; a
 * stale stash from another account is dropped.
 */
export function takePendingProfileNames(
  email: string,
): PendingProfileNames | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    sessionStorage.removeItem(STORAGE_KEY)
    const parsed = JSON.parse(raw) as PendingProfileNames
    if (parsed.email !== email) return null
    if (!parsed.first_name || !parsed.last_name) return null
    return parsed
  } catch {
    return null
  }
}
