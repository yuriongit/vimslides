import { useQuery } from "@tanstack/react-query"
import { MINUTE } from "@/constants/constants"
import { getAuthHeaders } from "@/lib/auth/get-auth-headers"
import { api } from "@/lib/clients/api/api.client"

/** The GET /profile shape: null names mean "no names set" (no row yet). */
export type ProfileView = {
  first_name: string | null
  last_name: string | null
}

/** Query keys are user-scoped: cached rows must never outlive the account. */
export const profileKey = (userId: string) => ["profile", userId] as const

export function useProfile(userId: string) {
  return useQuery({
    queryKey: profileKey(userId),
    queryFn: async (): Promise<ProfileView> => {
      const headers = await getAuthHeaders()
      const { data, error } = await api.profile.get({ headers })
      if (error) throw error
      return data
    },
    staleTime: MINUTE * 5,
  })
}

/**
 * "First Last" for display, or null when no names are set — callers keep
 * their existing fallback label so null/undefined/empty never renders.
 */
export function profileFullName(
  profile: { first_name: string | null; last_name: string | null } | undefined,
): string | null {
  if (!profile?.first_name || !profile.last_name) return null
  return `${profile.first_name} ${profile.last_name}`
}
