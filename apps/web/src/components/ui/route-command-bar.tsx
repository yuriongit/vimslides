import { useNavigate, useRouterState } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import { supabase } from "@/lib/clients/supabase/supabase.client"

/** Pages that own a command surface: the dashboard and the canvas editor. */
const SELF_HOSTED_PREFIXES = ["/presentations"]
/** Pages that never get the bar: the landing page and the auth screens. */
const EXCLUDED_EXACT = ["/", "/login", "/sign-up"]

export interface RouteCommand {
  name: string
  description: string
  to: string
}

/**
 * Navigation commands shared by every command surface. Names are picked
 * for comfort, not route paths.
 */
export const ROUTE_COMMANDS: RouteCommand[] = [
  {
    name: ":home",
    description: "Go to the presentations dashboard",
    to: "/presentations",
  },
  {
    name: ":settings",
    description: "Open the settings page",
    to: "/settings",
  },
  {
    name: ":docs",
    description: "Open the documentation",
    to: "/docs",
  },
]

/** One item per route command; the name carries the accent color. */
export function RouteCommandItems({ onNavigate }: { onNavigate: () => void }) {
  const navigate = useNavigate()
  return (
    <>
      {ROUTE_COMMANDS.map((route) => (
        <CommandItem
          key={route.name}
          value={route.name}
          onSelect={() => {
            void navigate({ to: route.to })
            onNavigate()
          }}
        >
          <div className="flex flex-col">
            <span className="text-primary">{route.name}</span>
            <span className="text-xs text-muted-foreground">
              {route.description}
            </span>
          </div>
        </CommandItem>
      ))}
    </>
  )
}

/**
 * The route command bar: a small `:` palette on every page without a
 * command surface of its own (settings, docs while signed in, ...). It
 * lists only the route commands — the dashboard's and canvas's richer
 * bars stay theirs, and the dashboard's integrates these same routes.
 */
export function RouteCmdBar() {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const [open, setOpen] = useState(false)
  const [authed, setAuthed] = useState(false)

  useEffect(() => {
    const readSession = () => {
      void supabase.auth.getSession().then(({ data }) => {
        setAuthed(Boolean(data.session))
      })
    }
    readSession()
    const { data } = supabase.auth.onAuthStateChange(readSession)
    return () => data.subscription.unsubscribe()
  }, [])

  // Public docs only surface the bar for a signed-in user; the landing
  // page, auth screens, dashboard and canvas never do (their own bars).
  const selfHosted = SELF_HOSTED_PREFIXES.some((p) => pathname.startsWith(p))
  const excluded = EXCLUDED_EXACT.includes(pathname)
  const onPublicDocs = pathname.startsWith("/docs")
  const enabled = !selfHosted && !excluded && (!onPublicDocs || authed)

  useEffect(() => {
    if (!enabled) return
    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement
      const isInteractive = target.closest(
        "input, textarea, select, button, a, [role='button'], [role='menuitem'], [role='dialog'], [role='alertdialog'], [contenteditable='true']",
      )
      if (e.key === ":" && !isInteractive) {
        e.preventDefault()
        setOpen(true)
      }
    }
    document.addEventListener("keydown", handleKeyDown)
    return () => document.removeEventListener("keydown", handleKeyDown)
  }, [enabled])

  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <Command>
        <CommandInput
          autoFocus
          className="font-mono font-semibold"
          placeholder="Execute a command…"
        />
        <CommandList>
          <CommandEmpty>No results found.</CommandEmpty>
          <CommandGroup heading="Go to">
            <RouteCommandItems onNavigate={() => setOpen(false)} />
          </CommandGroup>
        </CommandList>
      </Command>
    </CommandDialog>
  )
}
