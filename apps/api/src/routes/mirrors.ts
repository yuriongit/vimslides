import { Elysia } from "elysia"
import { z } from "zod"
import type { supabaseEntries } from "../lib/clients/supabase/supabase.client"
import { supabaseCtx } from "../lib/clients/supabase/supabase-middleware"
import { resolveMirrorStatuses } from "../lib/mirrors/service"

/**
 * Read-only mirror state: the editor polls this while preview generation
 * waits for pending first-slide mirrors, and refreshes it when a presigned
 * mirror URL expires in a long-lived session. It never triggers fetches —
 * only saves do.
 */
export const mirrorRoutes = new Elysia()
  .use(supabaseCtx<typeof supabaseEntries>())
  .post(
    "/mirrors/resolve",
    async ({ body }) => {
      return await resolveMirrorStatuses(body.urls)
    },
    {
      body: z.object({
        urls: z.array(z.string().min(1).max(2048)).min(1).max(100),
      }),
    },
  )
