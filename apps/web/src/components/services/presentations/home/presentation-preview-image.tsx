import { cn } from "cn"
import { useRef, useState } from "react"

/**
 * Dashboard grid thumbnail: a fixed 16:9 surface so the card never shifts
 * while the image loads. State is keyed to the current URL: a card that
 * starts without a preview mounts the image the moment one arrives (e.g.
 * a save's confirm writes a fresh URL into the list cache), and a URL swap
 * shimmers until the new image is ready. Null or failed URLs (including
 * expired presigned URLs) fall back to an identical-size "No preview"
 * tile. A load failure refetches the list once per failure episode — a
 * fresh URL gets a second chance; a genuinely broken preview settles on
 * the tile instead of looping.
 */
export function PresentationPreviewImage({
  url,
  title,
  onUrlExpired,
  className,
}: {
  url: string | null
  title: string
  onUrlExpired?: (() => void) | (() => Promise<unknown>)
  className?: string
}) {
  // Reset state during render when the URL prop changes (React's
  // adjust-state-on-prop-change pattern): every state below describes the
  // current URL only.
  const [viewedUrl, setViewedUrl] = useState<string | null>(url)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(url === null)
  // Remount counter for retries: forces a fresh load attempt even when a
  // refetched presigned URL is byte-identical (presigns minted within the
  // same second produce the same string).
  const [retryEpoch, setRetryEpoch] = useState(0)
  // One refetch per failure episode. A refetch mints a fresh URL for the
  // same key, so a per-URL guard could never terminate while the preview
  // stays broken; this re-arms after a successful load so a later expiry
  // still gets its chance.
  const refetchedRef = useRef(false)
  if (viewedUrl !== url) {
    setViewedUrl(url)
    setReady(false)
    setFailed(url === null)
  }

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
      // covers it while the current URL loads.
      && <div className="absolute inset-0 animate-pulse bg-muted/60" />}
      {url !== null && !showTile && (
        <img
          key={retryEpoch}
          src={url}
          alt={`Preview of ${title}`}
          loading="lazy"
          onLoad={() => {
            setReady(true)
            refetchedRef.current = false
          }}
          onError={() => {
            if (onUrlExpired && !refetchedRef.current) {
              refetchedRef.current = true
              // Wait for the refetch so the retry carries the fresh URL;
              // a broken key or a failed refetch settles on the tile.
              void Promise.resolve(onUrlExpired())
                .then(() => setRetryEpoch((epoch) => epoch + 1))
                .catch(() => setFailed(true))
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
