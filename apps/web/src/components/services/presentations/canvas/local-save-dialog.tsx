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
import type { LocalSaveChoice } from "@/hooks/use-vim-slides"

interface LocalSaveUnavailableDialogProps {
  open: boolean
  /** Resolves the pending `:wl` with the user's choice. */
  onChoice: (choice: LocalSaveChoice) => void
}

export function LocalSaveUnavailableDialog({
  open,
  onChoice,
}: LocalSaveUnavailableDialogProps) {
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onChoice("cancel")
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Too large for local storage</AlertDialogTitle>
          <AlertDialogDescription>
            This presentation exceeds the 4 MB local-storage limit, so it cannot
            be saved locally. Save it as a file or sync it to the cloud instead.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => onChoice("cancel")}>
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction variant="outline" onClick={() => onChoice("file")}>
            Save as file
          </AlertDialogAction>
          <AlertDialogAction onClick={() => onChoice("cloud")}>
            Sync to cloud
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
