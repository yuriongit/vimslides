import { useQueryClient } from "@tanstack/react-query"
import {
  createFileRoute,
  Outlet,
  redirect,
  useRouteContext,
} from "@tanstack/react-router"
import { useEffect } from "react"
import { AppNavbar } from "@/components/ui/app-navbar"
import { Toaster } from "@/components/ui/toast"
import { TooltipProvider } from "@/components/ui/tooltip"
import { useMiniVimInputs } from "@/hooks/use-mini-vim-inputs"
import { profileKey } from "@/hooks/use-profile"
import { useUserSettings } from "@/hooks/use-user-settings"
import { getAuthHeaders } from "@/lib/auth/get-auth-headers"
import { api } from "@/lib/clients/api/api.client"
import { supabase } from "@/lib/clients/supabase/supabase.client"
import { takePendingProfileNames } from "@/lib/pending-profile-names"
import { applyUserAccent } from "@/lib/user-accent"

export const Route = createFileRoute("/_authenticated")({
  beforeLoad: async ({ location }) => {
    const {
      data: { session },
    } = await supabase.auth.getSession()

    if (!session) {
      throw redirect({
        to: "/login",
        search: { redirect: location.href },
      })
    }

    return { user: session.user }
  },
  component: AuthenticatedLayout,
})

function AuthenticatedLayout() {
  const { user } = useRouteContext({ from: "/_authenticated" })
  const queryClient = useQueryClient()
  const settingsQuery = useUserSettings(user.id)

  // Onboarding completion: a sign-up that could not submit names yet (email
  // confirmation) stashed them; submit once, on the first authenticated
  // load, and write the result straight into the profile cache so the
  // sidebar and navbar show the names immediately.
  useEffect(() => {
    const pending = takePendingProfileNames(user.email ?? "")
    if (!pending) return
    void (async () => {
      try {
        const body = {
          first_name: pending.first_name,
          last_name: pending.last_name,
        }
        const headers = await getAuthHeaders()
        const { error } = await api.profile.onboarding.post(body, { headers })
        if (error) throw error
        queryClient.setQueryData(profileKey(user.id), body)
      } catch (err) {
        console.error("Failed to submit onboarding names", err)
      }
    })()
  }, [user.id, user.email, queryClient])

  // The saved accent applies app-wide once the row is available; the theme
  // keeps its existing localStorage-driven provider.
  useEffect(() => {
    if (settingsQuery.data) {
      applyUserAccent(settingsQuery.data.accent_color)
    }
  }, [settingsQuery.data])

  // Opt-in mini-vim keys for every input-area.
  useMiniVimInputs(settingsQuery.data?.use_mini_vim ?? false)

  return (
    <div className="flex min-h-screen w-full flex-col">
      <AppNavbar />
      <main className="mx-auto flex flex-col justify-center w-full max-w-8xl flex-1 px-6 py-6">
        <TooltipProvider delay={200}>
          <Outlet />
        </TooltipProvider>
        <Toaster />
      </main>
    </div>
  )
}
