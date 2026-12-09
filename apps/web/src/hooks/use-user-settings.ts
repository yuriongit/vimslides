import { useQuery } from "@tanstack/react-query"
import { type UserSettings, UserSettingsSchema } from "@vss/shared"
import { MINUTE } from "@/constants/constants"
import { getAuthHeaders } from "@/lib/auth/get-auth-headers"
import { api } from "@/lib/clients/api/api.client"

/** Query keys are user-scoped: cached rows must never outlive the account. */
export const settingsKey = (userId: string) => ["settings", userId] as const

/**
 * Server state for the user's settings row. Defaults on the API mean the
 * response is always a full UserSettings object, saved row or not.
 */
export function useUserSettings(userId: string) {
  return useQuery({
    queryKey: settingsKey(userId),
    queryFn: async (): Promise<UserSettings> => {
      const headers = await getAuthHeaders()
      const { data, error } = await api.settings.get({ headers })

      if (error) throw error
      // Row or defaults: normalize to the shared shape (drops row extras).
      const parsed = UserSettingsSchema.safeParse(data)
      if (!parsed.success) throw new Error("Invalid settings payload")
      return parsed.data
    },
    staleTime: MINUTE * 5,
    // Drafts live in local state; background refetches must not fight them.
    refetchOnWindowFocus: false,
  })
}
