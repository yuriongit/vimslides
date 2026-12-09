import { useEffect, useState } from "react"

export type PresentationsLayout = "grid" | "list"

const STORAGE_KEY = "vimslides:presentations-layout"

/**
 * The user's chosen layout, persisted in localStorage. An explicit local
 * choice always wins; the saved settings row only seeds the default when no
 * local override exists.
 */
export function usePresentationsLayout(defaultView?: PresentationsLayout) {
  const [layout, setLayout] = useState<PresentationsLayout>(() => {
    const saved =
      typeof window === "undefined" ? null : localStorage.getItem(STORAGE_KEY)
    if (saved === "grid" || saved === "list") return saved
    return defaultView ?? "grid"
  })

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, layout)
  }, [layout])

  return { layout, setLayout }
}
