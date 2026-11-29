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
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => onChoice("cancel")}>
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction
            variant="outline"
            onClick={() => onChoice("reload")}
          >
            Load cloud copy
          </AlertDialogAction>
          <AlertDialogAction onClick={() => onChoice("overwrite")}>
            Overwrite cloud
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
