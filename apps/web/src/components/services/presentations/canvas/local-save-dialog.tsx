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
  // f = save as file, s = sync to cloud, Esc = cancel.
  useDialogKeyCommands(open, {
    f: () => onChoice("file"),
    s: () => onChoice("cloud"),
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
          <AlertDialogTitle>Local storage budget reached</AlertDialogTitle>
          <AlertDialogDescription>
            The 3.5 MB local-storage budget is full, so this presentation cannot
            be saved locally. Save it as a file or sync it to the cloud instead.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => onChoice("cancel")}>
            Cancel
            <span className="ml-0.5 px-0.5 py-0.5 font-mono text-xs font-medium text-muted-foreground">
              Esc
            </span>
          </AlertDialogCancel>
          <AlertDialogAction
            variant="outline"
            shortcut="F"
            onClick={() => onChoice("file")}
          >
            Save as file
          </AlertDialogAction>
          <AlertDialogAction shortcut="S" onClick={() => onChoice("cloud")}>
            Sync to cloud
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
