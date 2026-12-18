import { Elysia } from "elysia"
import { supabaseEntries } from "./lib/clients/supabase/supabase.client"
import {
  supabaseCtx,
  wrapElysia,
} from "./lib/clients/supabase/supabase-middleware"
import { allowPrivateHosts } from "./lib/mirrors/fetcher"
import { mirrorsEnabled } from "./lib/mirrors/service"
import { checkBucketAccess } from "./lib/s3"
import { errorHandler } from "./middleware/error"
import { mirrorRoutes } from "./routes/mirrors"
import { presentationRoutes } from "./routes/presentations"
import { previewRoutes } from "./routes/preview"
import { profileRoutes } from "./routes/profile"
import { settingsRoutes } from "./routes/settings"

export const app = new Elysia()
  .use(errorHandler)
  .use(supabaseCtx<typeof supabaseEntries>())
  .use(presentationRoutes)
  .use(previewRoutes)
  .use(settingsRoutes)
  .use(mirrorRoutes)
  .use(profileRoutes)

export type App = typeof app

// The private-hosts escape hatch exists so local fixture servers can be
// mirrored. It must never survive into production: refuse to start.
if (allowPrivateHosts() && process.env.NODE_ENV === "production") {
  throw new Error(
    "MIRROR_ALLOW_PRIVATE_HOSTS is set but this is a production build; refusing to start",
  )
}

// Loud startup check: preview thumbnails depend on the S3 bucket being
// reachable. Logged, not fatal — the rest of the API still serves.
void checkBucketAccess()

if (!mirrorsEnabled()) {
  console.error(
    "Slide image mirroring is disabled (missing SUPABASE_SERVICE_ROLE_KEY);",
    "external images will fall back to their original URLs",
  )
}

export default {
  fetch: wrapElysia(supabaseEntries, (req) => app.handle(req)),
}
