import { cn } from "cn"
import { useEffect, useRef, useState } from "react"
import { StaticSlideBox } from "@/components/services/presentations/canvas/presentation-canvas"
import {
  normalizeSlides,
  type Slide,
} from "@/components/services/presentations/canvas/vim-slides.types"
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "@/hooks/use-vim-slides"

/**
 * First-slide preview for the dashboard grid. Reuses the editor's static
 * box renderer (the same one print and present mode use) inside a 960x540
 * canvas scaled down to whatever width the card has.
 */
export function SlidePreview({
  slides,
  className,
}: {
  /** The presentation's raw `slides` value (cloud JSON). */
  slides: unknown
  className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => setScale(el.clientWidth / LOGICAL_WIDTH)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const firstSlide: Slide | undefined = (() => {
    if (!Array.isArray(slides)) return undefined
    const normalized = normalizeSlides(slides as Slide[])
    return normalized[0]
  })()
  const boxes = firstSlide
    ? [...firstSlide.boxes].sort((a, b) => a.zIndex - b.zIndex)
    : []

  return (
    <div
      ref={ref}
      style={
        firstSlide?.background
          ? { backgroundColor: firstSlide.background }
          : undefined
      }
      className={cn(
        "relative aspect-video w-full overflow-hidden rounded-sm",
        !firstSlide?.background && "bg-background",
        className,
      )}
    >
      {scale > 0 && (
        <div
          className="absolute top-0 left-0 origin-top-left"
          style={{
            width: LOGICAL_WIDTH,
            height: LOGICAL_HEIGHT,
            transform: `scale(${scale})`,
          }}
        >
          {boxes.map((box) => (
            <StaticSlideBox key={box.id} box={box} />
          ))}
        </div>
      )}
    </div>
  )
}
