import type { SupabaseClient } from "@supabase/supabase-js"
import { ProfileSchema } from "@vss/shared"
import { Elysia } from "elysia"
import type { supabaseEntries } from "../lib/clients/supabase/supabase.client"
import { supabaseCtx } from "../lib/clients/supabase/supabase-middleware"
import { ApiError } from "../middleware/error"
import type { Database } from "../types/database.types"

/**
 * The signed-in user's names. A profile row exists only once the user has
 * set names (no signup trigger, no backfill), so reads return null names
 * for a missing row and both writes are upserts. The user id always comes
 * from the session; RLS scopes rows to their owner on top of the explicit
 * `.eq` filters.
 */
export const profileRoutes = new Elysia()
  .use(supabaseCtx<typeof supabaseEntries>())
  .get("/profile", async ({ supabase, jwtClaims }) => {
    const { data, error } = await supabase
      .from("profiles")
      .select("first_name, last_name")
      .eq("user_id", jwtClaims.sub)
      .maybeSingle()

    if (error) throw new ApiError(Number(error.code), error.message)

    // No row yet: null names mean "no names set".
    return {
      first_name: data?.first_name ?? null,
      last_name: data?.last_name ?? null,
    }
  })
  .post(
    "/profile/onboarding",
    async ({ body, supabase, jwtClaims }) => {
      return await upsertOwnNames(body, supabase, jwtClaims.sub)
    },
    { body: ProfileSchema },
  )
  .put(
    "/profile",
    async ({ body, supabase, jwtClaims }) => {
      return await upsertOwnNames(body, supabase, jwtClaims.sub)
    },
    { body: ProfileSchema },
  )

async function upsertOwnNames(
  body: { first_name: string; last_name: string },
  supabase: SupabaseClient<Database>,
  userId: string,
) {
  const { data, error } = await supabase
    .from("profiles")
    .upsert(
      {
        user_id: userId,
        first_name: body.first_name,
        last_name: body.last_name,
      },
      { onConflict: "user_id" },
    )
    .select("first_name, last_name")
    .eq("user_id", userId)
    .single()

  if (error) throw new ApiError(Number(error.code), error.message)
  if (!data) throw new ApiError(500, "Failed to save profile")

  return data
}
