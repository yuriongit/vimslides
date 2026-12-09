import type { PresentationOrderBy } from "@vss/shared"
import { PresentationOrderBySchema } from "@vss/shared"
import { useEffect, useState } from "react"

export const DEFAULT_PRESENTATIONS_ORDER: PresentationOrderBy = {
  key: "lastModified",
  direction: "desc",
}

const STORAGE_KEY = "vimslides:presentations-order"

/**
 * The user's chosen order, persisted in localStorage. An explicit local choice
 * always wins; the saved settings row only seeds the default when no local
 * override exists.
 */
export function usePresentationsOrder(defaultOrder?: PresentationOrderBy) {
  const [order, setOrder] = useState<PresentationOrderBy>(() => {
    if (typeof window === "undefined") {
      return defaultOrder ?? DEFAULT_PRESENTATIONS_ORDER
    }
    const saved = localStorage.getItem(STORAGE_KEY)
    if (!saved) return defaultOrder ?? DEFAULT_PRESENTATIONS_ORDER
    try {
      const parsed: unknown = JSON.parse(saved)
      const result = PresentationOrderBySchema.safeParse(parsed)
      return result.success
        ? result.data
        : (defaultOrder ?? DEFAULT_PRESENTATIONS_ORDER)
    } catch {
      return defaultOrder ?? DEFAULT_PRESENTATIONS_ORDER
    }
  })

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(order))
  }, [order])

  return { order, setOrder }
}
