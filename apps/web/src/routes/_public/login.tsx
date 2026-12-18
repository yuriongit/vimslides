import { createFileRoute, redirect } from "@tanstack/react-router"
import { LoginForm } from "@/components/login-form"
import { supabase } from "@/lib/clients/supabase/supabase.client"

export const Route = createFileRoute("/_public/login")({
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => {
    const r = search.redirect
    const safe =
      typeof r === "string" && r.startsWith("/") && !r.startsWith("//")

    return { redirect: safe ? r : undefined }
  },
  beforeLoad: async ({ search }) => {
    const {
      data: { session },
    } = await supabase.auth.getSession()

    if (session) {
      throw redirect({ href: search.redirect ?? "/presentations" })
    }
  },
  component: Login,
})

function Login() {
  const { redirect } = Route.useSearch()
  // The deep-link param the auth guard sets; the form's own `?next=` stays
  // supported as the legacy spelling.
  return LoginForm({ className: "max-w-sm w-full", next: redirect })
}
