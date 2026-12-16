import { cn } from "cn"
import { useRef, useState } from "react"

/**
 * Dashboard grid thumbnail: a fixed 16:9 surface so the card never shifts
 * while the image loads. Real thumbnails are lazy-loaded from S3; null or
 * failed URLs (including expired presigned URLs) fall back to an
 * identical-size "No preview" tile. A load failure refetches the list once
 * so a fresh presigned URL gets a second chance.
 */
export function PresentationPreviewImage({
  url,
  title,
  onUrlExpired,
  className,
}: {
  url: string | null
  title: string
  onUrlExpired?: () => void
  className?: string
}) {
  const [state, setState] = useState<"loading" | "ready" | "none">(
    url ? "loading" : "none",
  )
  // Only one refetch per mount: repeated failures mean the preview is
  // genuinely broken, not that the URL went stale.
  const refetchedRef = useRef(false)

  return (
    <div
      className={cn(
        "relative aspect-video w-full overflow-hidden rounded-md bg-muted/40",
        className,
      )}
    >
      {state === "loading" && url
      // Same shimmer the cards use elsewhere; sits under the image.
      && <div className="absolute inset-0 animate-pulse bg-muted/60" />}
      {url && state !== "none" && (
        <img
          src={url}
          alt={`Preview of ${title}`}
          loading="lazy"
          onLoad={() => setState("ready")}
          onError={() => {
            if (!refetchedRef.current) {
              refetchedRef.current = true
              onUrlExpired?.()
              // The refetched list brings a fresh URL through props; keep
              // showing the shimmer until that lands or fails again.
              return
            }
            setState("none")
          }}
          className={cn(
            "absolute inset-0 size-full object-cover",
            state === "ready" ? "opacity-100" : "opacity-0",
          )}
        />
      )}
      {state === "none" && (
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-xs text-muted-foreground">No preview</span>
        </div>
      )}
    </div>
  )
}
