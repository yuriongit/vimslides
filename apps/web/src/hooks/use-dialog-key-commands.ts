import { useEffect } from "react"

/**
 * Lets a modal dialog be answered from the keyboard: maps lowercased keys to
 * handlers while `open` (e.g. `{ s: save, d: discard }`). Esc is handled by
 * the dialog itself.
 */
export function useDialogKeyCommands(
  open: boolean,
  commands: Record<string, () => void>,
) {
  useEffect(() => {
    if (!open) return
    const handleKeyDown = (event: KeyboardEvent) => {
      const command = commands[event.key.toLowerCase()]
      if (command) {
        event.preventDefault()
        command()
      }
    }
    document.addEventListener("keydown", handleKeyDown)
    return () => document.removeEventListener("keydown", handleKeyDown)
  }, [commands, open])
}
