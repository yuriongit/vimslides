import { Elysia, status } from "elysia"
import { z } from "zod"
import type { supabaseEntries } from "../lib/clients/supabase/supabase.client"
import { supabaseCtx } from "../lib/clients/supabase/supabase-middleware"
import { createPreviewUploadUrl, deleteAsset, getPreviewUrl } from "../lib/s3"
import { ApiError } from "../middleware/error"

const PublicIdParamsSchema = z.object({
  id: z.uuid(),
})

const PREVIEW_HASH_SCHEMA = z.string().regex(/^[a-f0-9]{64}$/)

const PREVIEW_CONTENT_TYPES = ["image/webp", "image/png"] as const

/**
 * `previews/{userId}/{publicId}/{version}.{ext}` where version is the
 * preview hash. New content always gets a new key, so no cache
 * invalidation is ever needed.
 */
const previewKeyRegex = /^[a-f0-9]{64}\.(webp|png)$/

function previewKeyPrefix(userId: string, publicId: string) {
  return `previews/${userId}/${publicId}/`
}

/** Splits a confirmed key into its parts; null when it is not ours. */
function parsePreviewKey(key: string, userId: string, publicId: string) {
  const prefix = previewKeyPrefix(userId, publicId)
  if (!key.startsWith(prefix)) return null
  const match = previewKeyRegex.exec(key.slice(prefix.length))
  if (!match) return null
  return { hash: match[1], ext: match[2] as "webp" | "png" }
}

export const previewRoutes = new Elysia()
  .use(supabaseCtx<typeof supabaseEntries>())
  .post(
    "/presentations/:id/preview/upload-url",
    async ({ params, body, supabase, jwtClaims }) => {
      const { data, error } = await supabase
        .from("presentations")
        .select("public_id")
        .eq("public_id", params.id)
        .eq("user_id", jwtClaims.sub)
        .single()

      if (error) {
        if (error.code === "PGRST116") {
          return status(404, { error: "Presentation not found" })
        }
        throw new ApiError(Number(error.code), error.message)
      }
      if (!data) return status(404, { error: "Presentation not found" })

      const ext = body.contentType === "image/png" ? "png" : "webp"
      const key = `${previewKeyPrefix(jwtClaims.sub, params.id)}${body.hash}.${ext}`
      return await createPreviewUploadUrl({
        key,
        contentType: body.contentType,
      })
    },
    {
      params: PublicIdParamsSchema,
      body: z.object({
        contentType: z.enum(PREVIEW_CONTENT_TYPES),
        hash: PREVIEW_HASH_SCHEMA,
      }),
    },
  )
  .post(
    "/presentations/:id/preview/confirm",
    async ({ params, body, supabase, jwtClaims }) => {
      const parsed = parsePreviewKey(body.key, jwtClaims.sub, params.id)
      if (!parsed) {
        return status(403, {
          error: "Preview key does not belong to this presentation",
        })
      }

      const { data, error } = await supabase
        .from("presentations")
        .select("public_id, preview_key")
        .eq("public_id", params.id)
        .eq("user_id", jwtClaims.sub)
        .single()

      if (error) {
        if (error.code === "PGRST116") {
          return status(404, { error: "Presentation not found" })
        }
        throw new ApiError(Number(error.code), error.message)
      }
      if (!data) return status(404, { error: "Presentation not found" })

      const { data: updated, error: updateError } = await supabase
        .from("presentations")
        .update({ preview_key: body.key, preview_hash: parsed.hash })
        .eq("public_id", params.id)
        .eq("user_id", jwtClaims.sub)
        .select("last_modified")
        .single()

      if (updateError)
        throw new ApiError(Number(updateError.code), updateError.message)
      if (!updated) return status(404, { error: "Presentation not found" })

      // The superseded object is immutable garbage now; removal is
      // best-effort and must not fail the confirm.
      if (data.preview_key && data.preview_key !== body.key) {
        try {
          await deleteAsset(data.preview_key)
        } catch (err) {
          console.error(
            `Failed to delete replaced preview object ${data.preview_key}:`,
            err,
          )
        }
      }

      // The DB trigger bumps last_modified on every update — confirm
      // included. Return the bumped value so clients adopt it as their
      // sync point instead of mistaking their own write for a remote
      // change; content checks must compare content, never timestamps.
      return {
        ok: true,
        previewUrl: await getPreviewUrl(body.key),
        last_modified: updated.last_modified,
      }
    },
    {
      params: PublicIdParamsSchema,
      body: z.object({ key: z.string().min(1).max(256) }),
    },
  )
