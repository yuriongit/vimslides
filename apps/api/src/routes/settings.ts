import { USER_SETTINGS_DEFAULTS, UserSettingsSchema } from "@vss/shared"
import { Elysia } from "elysia"
import type { supabaseEntries } from "../lib/clients/supabase/supabase.client"
import { supabaseCtx } from "../lib/clients/supabase/supabase-middleware"
import { ApiError } from "../middleware/error"

export const settingsRoutes = new Elysia()
  .use(supabaseCtx<typeof supabaseEntries>())
  .get("/settings", async ({ supabase, jwtClaims }) => {
    const { data, error } = await supabase
      .from("user_settings")
      .select("*")
      .eq("user_id", jwtClaims.sub)
      .maybeSingle()

    if (error) throw new ApiError(Number(error.code), error.message)

    // No row yet: the defaults behave like a saved row for the client.
    return data ?? USER_SETTINGS_DEFAULTS
  })
  .put(
    "/settings",
    async ({ body, supabase, jwtClaims }) => {
      const { data, error } = await supabase
        .from("user_settings")
        .upsert(
          {
            user_id: jwtClaims.sub,
            theme: body.theme,
            accent_color: body.accent_color,
            confirm_cloud_writes: body.confirm_cloud_writes,
            show_key_hints: body.show_key_hints,
            use_mini_vim: body.use_mini_vim,
            sidebar_open: body.sidebar_open,
            default_order_key: body.default_order_key,
            default_order_direction: body.default_order_direction,
            default_view: body.default_view,
          },
          { onConflict: "user_id" },
        )
        .select("*")
        .single()

      if (error) throw new ApiError(Number(error.code), error.message)
      if (!data) throw new ApiError(500, "Failed to save settings")

      return data
    },
    { body: UserSettingsSchema },
  )
