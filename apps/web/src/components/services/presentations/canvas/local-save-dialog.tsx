import { useEffect } from "react"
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
  // Answerable from the keyboard: f = save as file, s = sync to cloud,
  // Esc = cancel (built into the alert dialog).
  useEffect(() => {
    if (!open) return
    const handleKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase()
      if (key === "f") {
        event.preventDefault()
        onChoice("file")
      } else if (key === "s") {
        event.preventDefault()
        onChoice("cloud")
      }
    }
    document.addEventListener("keydown", handleKeyDown)
    return () => document.removeEventListener("keydown", handleKeyDown)
  }, [onChoice, open])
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
            be saved locally. Save it as a file (F) or sync it to the cloud (S)
            instead.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => onChoice("cancel")}>
            Cancel (Esc)
          </AlertDialogCancel>
          <AlertDialogAction variant="outline" onClick={() => onChoice("file")}>
            Save as file (F)
          </AlertDialogAction>
          <AlertDialogAction onClick={() => onChoice("cloud")}>
            Sync to cloud (S)
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
