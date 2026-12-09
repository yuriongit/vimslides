import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { useDialogKeyCommands } from "@/hooks/use-dialog-key-commands"
import type { CloudConflictChoice } from "@/hooks/use-vim-slides"
import { formatDate } from "@/utils/format-date"

interface CloudConflictDialogProps {
  open: boolean
  /**
   * "confirm": plain write confirmation (Write / Cancel). "conflict": the
   * cloud copy moved since the last sync (Overwrite / Load / Cancel).
   */
  mode: "confirm" | "conflict"
  cloudLastModified?: string | null
  /** Resolves the pending cloud write with the user's choice. */
  onChoice: (choice: CloudConflictChoice) => void
}

export function CloudConflictDialog({
  open,
  mode,
  cloudLastModified,
  onChoice,
}: CloudConflictDialogProps) {
  // w = write (confirm mode), o = overwrite cloud / l = load cloud copy
  // (conflict mode), Esc = cancel.
  useDialogKeyCommands(
    open,
    mode === "confirm"
      ? { w: () => onChoice("write") }
      : {
          o: () => onChoice("overwrite"),
          l: () => onChoice("reload"),
        },
  )
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onChoice("cancel")
      }}
    >
      <AlertDialogContent className="auto-cols-fr">
        <AlertDialogHeader>
          <AlertDialogTitle>
            {mode === "confirm" ? "Write to cloud" : "Cloud copy changed"}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {mode === "confirm" ? (
              <>This will write your slides to the cloud copy.</>
            ) : (
              <>
                The cloud copy was modified
                {cloudLastModified
                  ? ` at ${formatDate(cloudLastModified)}`
                  : ""}{" "}
                since your last sync. Saving now would overwrite it.
                <br />
                <br />
                Additionally, loading the cloud copy would overwrite your local
                changes.
              </>
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => onChoice("cancel")}>
            Cancel
            <span className="ml-0.5 px-0.5 py-0.5 font-mono text-xs font-medium text-muted-foreground">
              Esc
            </span>
          </AlertDialogCancel>
          {mode === "confirm" ? (
            <AlertDialogAction shortcut="W" onClick={() => onChoice("write")}>
              Write
            </AlertDialogAction>
          ) : (
            <>
              <AlertDialogAction
                variant="outline"
                shortcut="L"
                onClick={() => onChoice("reload")}
              >
                Load cloud copy
              </AlertDialogAction>
              <AlertDialogAction
                shortcut="O"
                onClick={() => onChoice("overwrite")}
              >
                Overwrite cloud
              </AlertDialogAction>
            </>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
