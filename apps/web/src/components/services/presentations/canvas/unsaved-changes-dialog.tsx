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

interface UnsavedChangesDialogProps {
  open: boolean
  /** Write the local copy to cloud, then continue. */
  onSave: () => void
  /** Drop local changes, then continue. */
  onDiscard: () => void
  /** Stay and keep the local changes. */
  onCancel: () => void
}

export function UnsavedChangesDialog({
  open,
  onSave,
  onDiscard,
  onCancel,
}: UnsavedChangesDialogProps) {
  // s = save to cloud, d = discard, Esc = cancel.
  useDialogKeyCommands(open, {
    s: onSave,
    d: onDiscard,
  })
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onCancel()
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Unsaved changes</AlertDialogTitle>
          <AlertDialogDescription>
            This presentation has changes that were not written to the cloud
            yet. Continuing would discard them.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={onCancel}>Cancel (Esc)</AlertDialogCancel>
          <AlertDialogAction variant="outline" onClick={onDiscard}>
            Discard (D)
          </AlertDialogAction>
          <AlertDialogAction onClick={onSave}>Save (S)</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
