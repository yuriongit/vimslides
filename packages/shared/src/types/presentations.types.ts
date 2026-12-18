import type { Database } from "./database.types"

export type Presentation = Database["public"]["Tables"]["presentations"]["Row"]
export type PresentationId =
  Database["public"]["Tables"]["presentations"]["Row"]["public_id"]
/**
 * List-row shape for `GET /presentations`: presentation metadata plus a
 * presigned preview URL. Never the `slides` jsonb — the dashboard grid
 * renders the S3 thumbnail, and the full `Presentation` stays the
 * single-get/import shape.
 */
export type PresentationSummary = {
  public_id: PresentationId
  title: string
  description: string | null
  slide_count: number
  last_modified: string
  created_at: string
  previewUrl: string | null
}
