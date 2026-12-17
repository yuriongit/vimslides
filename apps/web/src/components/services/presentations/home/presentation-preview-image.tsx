import { cn } from "cn"
import { useRef, useState } from "react"

/**
 * Dashboard grid thumbnail: a fixed 16:9 surface so the card never shifts
 * while the image loads. State is keyed to the current URL: a card that
 * starts without a preview mounts the image the moment one arrives (e.g.
 * a save's confirm writes a fresh URL into the list cache), and a URL swap
 * shimmers until the new image is ready. Null or failed URLs (including
 * expired presigned URLs) fall back to an identical-size "No preview"
 * tile. A load failure refetches the list once per URL so a fresh
 * presigned URL gets a second chance.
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
  // Reset state during render when the URL prop changes (React's
  // adjust-state-on-prop-change pattern): every state below describes the
  // current URL only.
  const [viewedUrl, setViewedUrl] = useState<string | null>(url)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(url === null)
  if (viewedUrl !== url) {
    setViewedUrl(url)
    setReady(false)
    setFailed(url === null)
  }
  // One refetch per URL: repeated failures of the same URL mean the
  // preview is genuinely broken, not that the presigned URL went stale.
  const refetchedForRef = useRef<string | null>(null)

  const showTile = url === null || failed
  return (
    <div
      className={cn(
        "relative aspect-video w-full overflow-hidden rounded-md bg-muted/40",
        className,
      )}
    >
      {!ready && !showTile
      // Same shimmer the cards use elsewhere; sits under the image and
      // covers it while the new URL loads.
      && <div className="absolute inset-0 animate-pulse bg-muted/60" />}
      {url !== null && !showTile && (
        <img
          src={url}
          alt={`Preview of ${title}`}
          loading="lazy"
          onLoad={() => setReady(true)}
          onError={() => {
            if (onUrlExpired && refetchedForRef.current !== url) {
              refetchedForRef.current = url
              // The refetched list brings a fresh URL through props; keep
              // showing the shimmer until that lands or fails again.
              onUrlExpired()
              return
            }
            setFailed(true)
          }}
          className={cn(
            "absolute inset-0 size-full object-cover",
            ready ? "opacity-100" : "opacity-0",
          )}
        />
      )}
      {showTile && (
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-xs text-muted-foreground">No preview</span>
        </div>
      )}
    </div>
  )
}
