import { Elysia } from "elysia"
import { supabaseEntries } from "./lib/clients/supabase/supabase.client"
import {
  supabaseCtx,
  wrapElysia,
} from "./lib/clients/supabase/supabase-middleware"
import { checkBucketAccess } from "./lib/s3"
import { errorHandler } from "./middleware/error"
import { presentationRoutes } from "./routes/presentations"
import { previewRoutes } from "./routes/preview"
import { settingsRoutes } from "./routes/settings"

export const app = new Elysia()
  .use(errorHandler)
  .use(supabaseCtx<typeof supabaseEntries>())
  .use(presentationRoutes)
  .use(previewRoutes)
  .use(settingsRoutes)

export type App = typeof app

// Loud startup check: preview thumbnails depend on the S3 bucket being
// reachable. Logged, not fatal — the rest of the API still serves.
void checkBucketAccess()

export default {
  fetch: wrapElysia(supabaseEntries, (req) => app.handle(req)),
}
