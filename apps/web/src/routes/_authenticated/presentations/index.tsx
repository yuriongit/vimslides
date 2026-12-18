import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  createFileRoute,
  useNavigate,
  useRouteContext,
} from "@tanstack/react-router"
import type {
  PresentationId,
  PresentationInsert,
  PresentationUpdate,
} from "@vss/shared"
import { AppSidebar } from "@/components/app-sidebar"
import { PresentationsList } from "@/components/services/presentations/home/presentations-list"
import { Loading } from "@/components/ui/loading"
import { SidebarProvider } from "@/components/ui/sidebar"
import { MINUTE } from "@/constants/constants"
import {
  clearPresentationConflict,
  clearPresentationDirty,
} from "@/hooks/use-dirty-presentations"
import { usePresentationsOrder } from "@/hooks/use-presentations-order"
import { useUserSettings } from "@/hooks/use-user-settings"
import { getAuthHeaders } from "@/lib/auth/get-auth-headers"
import { api } from "@/lib/clients/api/api.client"
import type { ImportedPresentationData } from "@/lib/presentation-import"

export const Route = createFileRoute("/_authenticated/presentations/")({
  component: Presentations,
})
function Presentations() {
  const user = useRouteContext({ from: "/_authenticated" })
  const navigate = useNavigate()
  // Access the client
  const queryClient = useQueryClient()
  // Saved settings seed the dashboard defaults; an explicit local choice
  // (localStorage) always wins inside the hooks.
  const settingsQuery = useUserSettings(user.user.id)
  const settings = settingsQuery.data
  // Selected order persisted in localStorage; defaults to the saved settings
  // row's default, falling back to last modified, desc.
  const { order: orderBy, setOrder: setOrderBy } = usePresentationsOrder(
    settings
      ? {
          key: settings.default_order_key,
          direction: settings.default_order_direction,
        }
      : undefined,
  )
  // Query keys are user-scoped: cached rows must never outlive the account.
  const presentationsKey = ["presentations", user.user.id] as const
  // Queries
  const presentationsQuery = useQuery({
    queryKey: [...presentationsKey, orderBy],
    queryFn: async () => {
      const headers = await getAuthHeaders()
      const { data, error } = await api.presentations.get({
        headers: headers,
        query: { orderBy },
      })

      if (error) throw error
      return data
    },
    staleTime: MINUTE * 5,
    refetchInterval: MINUTE * 20,
    refetchIntervalInBackground: false,
  })
  // Mutations
  const presentationCreateMutation = useMutation({
    mutationFn: async (
      presentation: PresentationInsert,
    ): Promise<PresentationId> => {
      const authHeaders = await getAuthHeaders()
      const { data, error } = await api.presentations.post(presentation, {
        headers: authHeaders,
      })

      if (error) throw error
      if (!data) throw new Error("Failed to create presentation")
      return data.public_id
    },
    onSuccess: (id) => {
      queryClient.invalidateQueries({ queryKey: ["presentations"] })
      void navigate({
        to: "/presentations/$id",
        params: { id: String(id) },
      })
    },
  })
  const presentationDeleteMutation = useMutation({
    mutationFn: async (id: PresentationId) => {
      const authHeaders = await getAuthHeaders()
      const { error } = await api.presentations.delete(
        { public_id: id },
        { headers: authHeaders },
      )
      if (error) throw error
    },
    onSuccess: (_data, id) => {
      // The presentation is gone: drop its sync flags.
      clearPresentationDirty(id)
      clearPresentationConflict(id)
      // Invalidate and refetch
      queryClient.invalidateQueries({ queryKey: presentationsKey })
    },
  })
  // Import: create the presentation in cloud (clean baseline) and
  // immediately save the imported slides, so it behaves like one opened
  // from cloud.
  const presentationImportMutation = useMutation({
    mutationFn: async (imported: ImportedPresentationData) => {
      const authHeaders = await getAuthHeaders()
      const { data: created, error: createError } =
        await api.presentations.post(
          { title: imported.title, description: null },
          { headers: authHeaders },
        )
      if (createError || !created) {
        throw new Error("Failed to create presentation")
      }
      const { error: slidesError } = await api
        .presentations({ id: created.public_id })
        .patch({ slides: imported.slides }, { headers: await getAuthHeaders() })
      if (slidesError) {
        throw new Error("Failed to save imported slides")
      }
      return created.public_id
    },
    onSuccess: (id) => {
      queryClient.invalidateQueries({ queryKey: presentationsKey })
      void navigate({
        to: "/presentations/$id",
        params: { id: String(id) },
      })
    },
  })
  const presentationUpdateMutation = useMutation({
    mutationKey: ["presentations"],
    mutationFn: async (presentation: PresentationUpdate) => {
      const authHeaders = await getAuthHeaders()
      const { data, error } = await api.presentations.patch(presentation, {
        headers: authHeaders,
      })

      if (error) throw error
      return data
    },
    onSuccess: () => {
      // Invalidate and refetch
      queryClient.invalidateQueries({ queryKey: presentationsKey })
    },
  })

  // The empty state renders bare: no sidebar is mounted, visible, or
  // holding layout space until the account has a presentation. The
  // navbar's account menu stays reachable either way.
  const list = (
    <PresentationsList
      user={user.user}
      presentations={presentationsQuery.data ?? []}
      orderBy={orderBy}
      onOrderChange={setOrderBy}
      defaultLayout={settings?.default_view}
      importFn={presentationImportMutation.mutateAsync}
      syncFn={async () => {
        const { data } = await presentationsQuery.refetch({
          throwOnError: true,
        })
        return data ?? []
      }}
      createFn={presentationCreateMutation.mutateAsync}
      deleteFn={presentationDeleteMutation.mutateAsync}
      updateFn={presentationUpdateMutation.mutateAsync}
    />
  )

  return (
    <div className="flex flex-col items-center justify-center">
      {presentationsQuery.isLoading || settingsQuery.isLoading ? (
        <Loading />
      ) : presentationsQuery.isError ? (
        <p>{`Error: ${presentationsQuery.error.message}`}</p>
      ) : (presentationsQuery.data ?? []).length >= 1 ? (
        <SidebarProvider defaultOpen={settings?.sidebar_open ?? true}>
          <AppSidebar />
          {list}
        </SidebarProvider>
      ) : (
        list
      )}
    </div>
  )
}
