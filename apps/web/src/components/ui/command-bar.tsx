import type { PresentationSummary } from "@vss/shared"
import { useEffect, useState } from "react"
import type {
  ActionCommand,
  PickerCommand,
  PresentationCommand,
} from "@/components/services/presentations/home/presentation-commands"
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command"
import { RouteCommandItems } from "@/components/ui/route-command-bar"
import { formatDate } from "@/utils/format-date"

export function usePresentationsViewBar(
  isOpen: boolean,
  setIsOpen: React.Dispatch<React.SetStateAction<boolean>>,
) {
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement

      const isInteractive = target.closest(
        "input, textarea, select, button, a, [role='button'], [role='menuitem'], [role='dialog'], [role='alertdialog'], [contenteditable='true']",
      )

      if (e.key === ":" && !isOpen && !isInteractive) {
        e.preventDefault()
        setIsOpen(true)
      }

      if (e.key === "Escape" && isOpen) {
        setIsOpen(false)
      }
    }

    document.addEventListener("keydown", handleKeyDown)
    return () => document.removeEventListener("keydown", handleKeyDown)
  }, [isOpen, setIsOpen])
}

type PresentationsViewBarProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  commands: PresentationCommand[]
  presentations: PresentationSummary[]
}

export function PresentationsCmdBar({
  open,
  onOpenChange,
  commands,
  presentations,
}: PresentationsViewBarProps) {
  const [activePicker, setActivePicker] = useState<PickerCommand | null>(null)
  const [search, setSearch] = useState("")

  // A command that accepts typed arguments, matched by its name or an alias
  // when the input is `<name> <args>`, e.g. `:order mod asc` (the leading
  // colon is optional).
  const normalizedSearch = search.startsWith(":") ? search : `:${search}`
  let argCommand: ActionCommand | null = null
  let argMatchedName = ""
  for (const command of commands) {
    if (command.kind !== "action" || command.apply === undefined) continue
    const match = [command.name, ...(command.aliases ?? [])].find((name) =>
      normalizedSearch.startsWith(`${name} `),
    )
    if (match) {
      argCommand = command
      argMatchedName = match
      break
    }
  }

  // Covers every way the bar can close (Escape, outside click, :q, a pick)
  useEffect(() => {
    if (!open) {
      setActivePicker(null)
      setSearch("")
    }
  }, [open])

  function goBack() {
    setActivePicker(null)
    setSearch("")
  }

  function handleSelectCommand(command: PresentationCommand) {
    if (command.kind === "picker") {
      setActivePicker(command)
      setSearch("")
      return
    }
    command.execute()
    onOpenChange(false)
  }

  function handleSelectPresentation(presentation: PresentationSummary) {
    activePicker?.onPick(presentation)
    onOpenChange(false)
  }

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      {/* key remounts Command on page change so cmdk's highlighted item resets */}
      <Command key={activePicker?.name ?? "root"}>
        <CommandInput
          autoFocus
          className="font-mono font-semibold"
          placeholder={
            activePicker
              ? `${activePicker.name}: type a presentation title…`
              : "Execute a command…"
          }
          value={search}
          onValueChange={setSearch}
          onKeyDown={(e) => {
            if (e.key === "Backspace" && search === "" && activePicker) {
              e.preventDefault()
              goBack()
            }
          }}
        />

        <CommandList>
          {!argCommand ? (
            <CommandEmpty>
              {activePicker ? "No presentations found." : "No results found."}
            </CommandEmpty>
          ) : null}

          {activePicker ? (
            <>
              <CommandGroup>
                <CommandItem value=":back" onSelect={goBack}>
                  <div className="flex flex-col">
                    <span>:back</span>
                    <span className="text-xs text-muted-foreground">
                      Return to commands
                    </span>
                  </div>
                </CommandItem>
              </CommandGroup>
              <CommandSeparator />
              <CommandGroup heading={activePicker.description}>
                {presentations.map((p) => (
                  <CommandItem
                    key={p.public_id}
                    value={p.public_id}
                    keywords={[
                      p.title,
                      p.public_id,
                      formatDate(p.last_modified),
                      formatDate(p.created_at),
                    ]}
                    onSelect={() => handleSelectPresentation(p)}
                  >
                    <div className="min-w-full">
                      <div className="flex min-w-full items-center justify-between gap-4">
                        <span className="truncate max-w-xs font-medium">
                          {p.title}
                        </span>
                        <span
                          className="max-w-30 shrink-0 truncate text-xs text-muted-foreground"
                          title={p.public_id}
                        >
                          ID-{p.public_id}
                        </span>
                      </div>

                      <div className="w-full flex flex-col">
                        <span className="shrink-0 text-xs text-primary">
                          Modified: {formatDate(p.last_modified)}
                        </span>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          Creation: {formatDate(p.created_at)}
                        </span>
                      </div>
                    </div>
                  </CommandItem>
                ))}
              </CommandGroup>
            </>
          ) : (
            <>
              {argCommand ? (
                <>
                  {/* forceMount: the run item never scores in cmdk's filter
                      (it doesn't register while force-mounted), which would
                      hide the whole group */}
                  <CommandGroup
                    forceMount
                    heading={`${argCommand.name} with arguments`}
                  >
                    <CommandItem
                      forceMount
                      value={search}
                      onSelect={() => {
                        argCommand.apply?.(
                          normalizedSearch.slice(argMatchedName.length + 1),
                        )
                        onOpenChange(false)
                      }}
                    >
                      <div className="flex flex-col">
                        <span>{search.trim()}</span>
                        <span className="text-xs text-muted-foreground">
                          Press enter to run
                        </span>
                      </div>
                    </CommandItem>
                  </CommandGroup>
                  <CommandSeparator />
                </>
              ) : null}
              <CommandGroup heading="Go to">
                <RouteCommandItems onNavigate={() => onOpenChange(false)} />
              </CommandGroup>
              <CommandSeparator />
              <CommandGroup heading="Presentations">
                {commands.map((command) => (
                  <CommandItem
                    key={command.name}
                    value={command.name}
                    keywords={command.aliases}
                    onSelect={() => handleSelectCommand(command)}
                  >
                    <div className="flex flex-col">
                      <span>{command.name}</span>
                      <span className="text-xs text-muted-foreground">
                        {command.description}
                      </span>
                    </div>
                  </CommandItem>
                ))}
              </CommandGroup>
            </>
          )}
        </CommandList>
      </Command>
    </CommandDialog>
  )
}
