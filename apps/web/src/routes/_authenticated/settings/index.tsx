import { useMutation, useQueryClient } from "@tanstack/react-query"
import { createFileRoute, useRouteContext } from "@tanstack/react-router"
import { type UserSettings, UserSettingsSchema } from "@vss/shared"
import { SettingsPanel } from "@/components/services/settings/settings-panel"
import { Loading } from "@/components/ui/loading"
import { settingsKey, useUserSettings } from "@/hooks/use-user-settings"
import { getAuthHeaders } from "@/lib/auth/get-auth-headers"
import { api } from "@/lib/clients/api/api.client"

export const Route = createFileRoute("/_authenticated/settings/")({
  component: Settings,
})

function Settings() {
  const user = useRouteContext({ from: "/_authenticated" })
  const queryClient = useQueryClient()
  const settingsQuery = useUserSettings(user.user.id)

  const saveSettingsMutation = useMutation({
    mutationFn: async (settings: UserSettings): Promise<UserSettings> => {
      const headers = await getAuthHeaders()
      const { data, error } = await api.settings.put(settings, { headers })

      if (error) throw error
      if (!data) throw new Error("Failed to save settings")
      const parsed = UserSettingsSchema.safeParse(data)
      if (!parsed.success) throw new Error("Invalid settings payload")
      return parsed.data
    },
    onSuccess: (settings) => {
      queryClient.setQueryData(settingsKey(user.user.id), settings)
    },
  })

  return (
    <div className="flex h-full min-h-0 w-full flex-col">
      {settingsQuery.isLoading ? (
        <Loading />
      ) : settingsQuery.isError || !settingsQuery.data ? (
        <p>{`Error: ${settingsQuery.error?.message ?? "Failed to load settings"}`}</p>
      ) : (
        <SettingsPanel
          saved={settingsQuery.data}
          saveFn={saveSettingsMutation.mutateAsync}
        />
      )}
    </div>
  )
}
