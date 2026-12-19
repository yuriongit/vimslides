import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

/**
 * Shared chrome for the editor's which-key style popups (which-key hint
 * bar, keymap guide, box style bar): one header row and one keycap style
 * so the surfaces read identically.
 */
export function PopupHeader({
  title,
  trailing,
}: {
  title: string
  trailing?: ReactNode
}) {
  return (
    <div className="mb-2 flex items-center justify-between border-b border-border pb-1.5">
      <span className="font-semibold text-primary">{title}</span>
      {trailing}
    </div>
  )
}

/** Keycap chip: the same style the which-key bindings use. */
export function KeyCap({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <kbd
      className={cn(
        "shrink-0 rounded border border-border bg-muted px-1.5 py-0.5 text-xs font-semibold text-foreground",
        className,
      )}
    >
      {children}
    </kbd>
  )
}
