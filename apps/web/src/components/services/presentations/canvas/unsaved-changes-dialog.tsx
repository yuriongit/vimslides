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
  /** Dialog title; defaults to the presentation copy. */
  title?: string
  /** Body copy; defaults to the presentation copy. */
  description?: string
  /** Write the local copy to cloud, then continue. */
  onSave: () => void
  /** Drop local changes, then continue. */
  onDiscard: () => void
  /** Stay and keep the local changes. */
  onCancel: () => void
}

export function UnsavedChangesDialog({
  open,
  title = "Unsaved changes",
  description = "This presentation has changes that were not written to the cloud yet. Continuing would discard them.",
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
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={onCancel}>
            Cancel
            <span className="ml-0.5 px-0.5 py-0.5 font-mono text-xs font-medium text-muted-foreground">
              Esc
            </span>
          </AlertDialogCancel>
          <AlertDialogAction variant="outline" shortcut="D" onClick={onDiscard}>
            Discard
          </AlertDialogAction>
          <AlertDialogAction shortcut="S" onClick={onSave}>
            Save
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
