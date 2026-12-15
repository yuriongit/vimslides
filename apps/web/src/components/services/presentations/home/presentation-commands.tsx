import type { Presentation, PresentationOrderBy } from "@vss/shared"
import { toast } from "@/components/ui/toast"

type CommandBase = {
  name: string
  description: string
  /** Alternative command names that run the same thing (e.g. :imp for :import). */
  aliases?: string[]
}

export type ActionCommand = CommandBase & {
  kind: "action"
  execute: () => void
  /**
   * Accepts typed arguments from the command input, e.g. `:order mod asc`.
   * When present, the command bar renders a "run with arguments" item for
   * `<name> <args>` input.
   */
  apply?: (args: string) => void
}

export type PickerCommand = CommandBase & {
  kind: "picker"
  onPick: (presentation: Presentation) => void
}

export type PresentationCommand = ActionCommand | PickerCommand

type PresentationCommands = {
  onCreate: () => void
  onImport: (sourceQuery?: string) => void
  onSync: () => void
  onGrid: () => void
  onList: () => void
  onOrder: (order: PresentationOrderBy) => void
  onClose: () => void
  onOpen: (presentation: Presentation) => void
  onDelete: (presentation: Presentation) => void
  onEdit: (presentation: Presentation) => void
  onSettings: () => void
}

const ORDER_USAGE = ":order <modified/mod|created/cre> <asc|desc>"

function showOrderUsage() {
  toast.add({
    type: "info",
    title: (
      <>
        Usage (<span className="text-primary">:order</span>)
      </>
    ),
    description: ORDER_USAGE,
  })
}

export function parseOrderArgs(args: string): PresentationOrderBy | null {
  const match = /^(mod(?:ified)?|cre(?:ated)?)\s+(asc|desc)$/i.exec(args.trim())
  if (!match) return null
  const [keyArg, directionArg] = match.slice(1)
  if (!keyArg || !directionArg) return null
  return {
    key: keyArg.toLowerCase().startsWith("cre") ? "createdAt" : "lastModified",
    direction: directionArg.toLowerCase() === "desc" ? "desc" : "asc",
  }
}

export function definePresentationCommands({
  onCreate,
  onImport,
  onSync,
  onGrid,
  onList,
  onOrder,
  onClose,
  onOpen,
  onDelete,
  onEdit,
  onSettings,
}: PresentationCommands): PresentationCommand[] {
  return [
    {
      kind: "action",
      name: ":newp",
      description: "Create presentation",
      execute: onCreate,
    },
    {
      kind: "action",
      name: ":import",
      aliases: [":imp"],
      description:
        "Import presentation — :import [source] (defaults to the only source)",
      execute: () => onImport(),
      apply: (args) => onImport(args),
    },
    {
      kind: "picker",
      name: ":openp",
      description: "Open presentation",
      onPick: onOpen,
    },
    {
      kind: "picker",
      name: ":metap",
      description: "Edit presentation metadata",
      onPick: onEdit,
    },
    {
      kind: "picker",
      name: ":delp",
      description: "Delete presentation",
      onPick: onDelete,
    },
    {
      kind: "action",
      name: ":sync",
      description: "Sync / refresh presentations",
      execute: onSync,
    },
    {
      kind: "action",
      name: ":settings",
      description: "Open the settings page",
      execute: onSettings,
    },
    {
      kind: "action",
      name: ":grid",
      description: "Switch to grid layout",
      execute: onGrid,
    },
    {
      kind: "action",
      name: ":list",
      description: "Switch to list layout",
      execute: onList,
    },
    {
      kind: "action",
      name: ":order",
      description: "Order presentations — :order <mod|cre> <asc|desc>",
      execute: showOrderUsage,
      apply: (args) => {
        const order = parseOrderArgs(args)
        if (!order) {
          showOrderUsage()
          return
        }
        onOrder(order)
      },
    },
    {
      kind: "action",
      name: ":q",
      description: "Close command bar",
      execute: onClose,
    },
  ]
}
