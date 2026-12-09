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
import { useUserSettings } from "@/hooks/use-user-settings"
import { supabase } from "@/lib/clients/supabase/supabase.client"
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
  const settingsQuery = useUserSettings(user.id)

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
