import { useQuery, useQueryClient } from "@tanstack/react-query"
import {
  createFileRoute,
  useNavigate,
  useRouteContext,
} from "@tanstack/react-router"
import { useState } from "react"
import { z } from "zod"
import { CloudConflictDialog } from "@/components/services/presentations/canvas/cloud-conflict-dialog"
import { PresentationCanvas } from "@/components/services/presentations/canvas/presentation-canvas"
import {
  normalizeSlides,
  type Slide,
} from "@/components/services/presentations/canvas/vim-slides.types"
import { Loading } from "@/components/ui/loading"
import { useUserSettings } from "@/hooks/use-user-settings"
import type {
  CloudConflictChoice,
  CloudWriteBase,
  CloudWriteResult,
} from "@/hooks/use-vim-slides"
import { getAuthHeaders } from "@/lib/auth/get-auth-headers"
import { api } from "@/lib/clients/api/api.client"

export const Route = createFileRoute("/_authenticated/presentations/$id")({
  component: PresentationEditor,
})

function PresentationEditor() {
  const { id } = Route.useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { user } = useRouteContext({ from: "/_authenticated" })
  const isValidId = z.uuid().safeParse(id).success
  const [dialog, setDialog] = useState<{
    mode: "confirm" | "conflict"
    cloudLastModified?: string | null
    resolve: (choice: CloudConflictChoice) => void
  } | null>(null)

  // Query keys are user-scoped: cached rows must never outlive the account.
  const presentationKey = ["presentation", user.id, id] as const
  const settingsQuery = useUserSettings(user.id)

  const presentationQuery = useQuery({
    queryKey: presentationKey,
    enabled: isValidId,
    queryFn: async () => {
      const headers = await getAuthHeaders()
      const { data, error, status } = await api
        .presentations({ id })
        .get({ headers })

      if (error || !data) {
        throw new Error(
          status === 404
            ? "Presentation not found"
            : "Failed to load presentation",
        )
      }
      return data
    },
  })

  async function fetchPresentation(presentationId: string) {
    const headers = await getAuthHeaders()
    const { data, error, status } = await api
      .presentations({ id: presentationId })
      .get({ headers })

    if (error || !data) {
      throw new Error(
        status === 404
          ? "Presentation not found"
          : "Failed to load presentation",
      )
    }
    return data
  }

  if (!isValidId) return <p>Invalid presentation</p>
  if (presentationQuery.isLoading) return <Loading />
  if (presentationQuery.isError || !presentationQuery.data) {
    return <p>Error: {presentationQuery.error?.message ?? "Not found"}</p>
  }

  const presentation = presentationQuery.data
  const cloudSlides = Array.isArray(presentation.slides)
    ? (presentation.slides as unknown as Slide[])
    : []

  // Cloud is authoritative: before pushing, detect a stale base (cloud moved
  // since local's last sync) and let the user decide instead of silently
  // overwriting. Ex-command writes (`base.confirm`) also confirm the write
  // itself — the setting that disables this confirmation will plug in here.
  async function handleCloudWrite(
    slides: Slide[],
    base: CloudWriteBase,
  ): Promise<CloudWriteResult> {
    if (!base.force) {
      const fresh = await fetchPresentation(presentation.public_id)
      const freshSlides = Array.isArray(fresh.slides)
        ? (fresh.slides as unknown as Slide[])
        : []
      // A `last_modified` bump without a slides change (metadata edits,
      // redundant writes) is not a conflict — only diverging content is.
      const contentMatches =
        base.slidesKey === JSON.stringify(normalizeSlides(freshSlides))
      const stale =
        base.lastModified !== null
        && fresh.last_modified !== base.lastModified
        && !contentMatches

      if (base.confirm || stale) {
        const choice = await new Promise<CloudConflictChoice>((resolve) => {
          setDialog({
            mode: stale ? "conflict" : "confirm",
            cloudLastModified: stale ? fresh.last_modified : null,
            resolve,
          })
        })
        if (choice === "cancel") return { status: "cancelled" }
        if (choice === "reload") {
          await queryClient.refetchQueries({ queryKey: presentationKey })
          return {
            status: "reloaded",
            slides: freshSlides,
            lastModified: fresh.last_modified,
          }
        }
        // "write" (confirmed plain write) and "overwrite" fall through to
        // the PATCH below.
      }
    }

    const { data, error } = await api
      .presentations({ id: presentation.public_id })
      .patch({ slides }, { headers: await getAuthHeaders() })

    if (error || !data) throw new Error("Cloud write failed")

    // Seed the cache with the authoritative post-write state so the editor's
    // cloud baseline matches cloud before the refetch reconciles.
    queryClient.setQueryData<typeof presentation>(presentationKey, (old) =>
      old
        ? {
            ...old,
            slides: slides as unknown as typeof old.slides,
            slide_count: data.slide_count,
            last_modified: data.last_modified,
          }
        : old,
    )
    await queryClient.refetchQueries({ queryKey: presentationKey })
    await queryClient.invalidateQueries({
      queryKey: ["presentations", user.id],
    })

    // Cloud stores the pushed slides verbatim; its returned `last_modified`
    // is the new sync point.
    return { status: "saved", slides, lastModified: data.last_modified }
  }

  function resolveDialog(choice: CloudConflictChoice) {
    dialog?.resolve(choice)
    setDialog(null)
  }

  return (
    <>
      <CloudConflictDialog
        open={dialog !== null}
        mode={dialog?.mode ?? "confirm"}
        cloudLastModified={dialog?.cloudLastModified}
        onChoice={resolveDialog}
      />
      <PresentationCanvas
        initialCloudSlides={cloudSlides}
        initialPreviewHash={presentation.preview_hash}
        initialMirrors={presentation.mirrors}
        onMirrorsRefreshed={() => {
          void queryClient.refetchQueries({ queryKey: presentationKey })
        }}
        cloudLastModified={presentation.last_modified}
        onCloudWrite={handleCloudWrite}
        presentationId={presentation.public_id}
        title={presentation.title}
        onExitToDashboard={() => void navigate({ to: "/presentations" })}
        onOpenSettings={() => void navigate({ to: "/settings" })}
        confirmCloudWrites={settingsQuery.data?.confirm_cloud_writes ?? true}
        showKeyHints={settingsQuery.data?.show_key_hints ?? true}
      />
    </>
  )
}
