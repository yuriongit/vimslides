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
  cloudLastModified?: string | null
  /** Resolves the pending cloud write with the user's choice. */
  onChoice: (choice: CloudConflictChoice) => void
}

export function CloudConflictDialog({
  open,
  cloudLastModified,
  onChoice,
}: CloudConflictDialogProps) {
  // o = overwrite cloud, l = load cloud copy, Esc = cancel.
  useDialogKeyCommands(open, {
    o: () => onChoice("overwrite"),
    l: () => onChoice("reload"),
  })
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onChoice("cancel")
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Cloud copy changed</AlertDialogTitle>
          <AlertDialogDescription>
            The cloud copy was modified
            {cloudLastModified ? ` at ${formatDate(cloudLastModified)}` : ""}{" "}
            since your last sync. Saving now would overwrite it.
            <br />
            <br />
            Additionally, loading the cloud copy would overwrite your local
            changes.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => onChoice("cancel")}>
            Cancel (Esc)
          </AlertDialogCancel>
          <AlertDialogAction
            variant="outline"
            onClick={() => onChoice("reload")}
          >
            Load cloud copy (L)
          </AlertDialogAction>
          <AlertDialogAction onClick={() => onChoice("overwrite")}>
            Overwrite cloud (O)
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
