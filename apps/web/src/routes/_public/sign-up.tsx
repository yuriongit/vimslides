import { createFileRoute, redirect } from "@tanstack/react-router"
import { SignUpForm } from "@/components/sign-up-form"
import { supabase } from "@/lib/clients/supabase/supabase.client"

export const Route = createFileRoute("/_public/sign-up")({
  // Same guard as /login: a signed-in user landing here (typed URL,
  // bookmark, back button) goes straight to the dashboard. beforeLoad
  // awaits the session, so the form never mounts while auth resolves and
  // no signed-out user is ever redirected.
  beforeLoad: async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession()

    if (session) {
      throw redirect({ href: "/presentations" })
    }
  },
  component: RouteComponent,
})

function RouteComponent() {
  return SignUpForm({ className: "max-w-sm w-full" })
}
