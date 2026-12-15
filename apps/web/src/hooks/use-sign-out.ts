import { useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"
import { useCallback } from "react"
import { clearAllPresentationState } from "@/hooks/use-dirty-presentations"
import { supabase } from "@/lib/clients/supabase/supabase.client"
import { applyUserAccent } from "@/lib/user-accent"

/**
 * Signs the user out and drops everything that belonged to the signed-in
 * account: cached query rows, session sync flags, and the applied accent,
 * so another account never sees them. Shared by the navbar and sidebar.
 */
export function useSignOut() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  return useCallback(async () => {
    const { error } = await supabase.auth.signOut()
    if (error) {
      return
    }
    queryClient.clear()
    clearAllPresentationState()
    applyUserAccent(null)
    await navigate({ to: "/login" })
  }, [queryClient, navigate])
}
