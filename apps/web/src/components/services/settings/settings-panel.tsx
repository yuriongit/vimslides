import type { UseMutateAsyncFunction } from "@tanstack/react-query"
import { useBlocker } from "@tanstack/react-router"
import type { UserSettings } from "@vss/shared"
import { cn } from "cn"
import { useCallback, useEffect, useRef, useState } from "react"
import { UnsavedChangesDialog } from "@/components/services/presentations/canvas/unsaved-changes-dialog"
import { SettingsSections } from "@/components/services/settings/settings-sections"
import { useTheme } from "@/components/theme-provider"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import { applyUserAccent, hasUserAccentOverride } from "@/lib/user-accent"
import { errorMessage } from "@/utils/error-messages"

type SettingsPanelProps = {
  saved: UserSettings
  saveFn: UseMutateAsyncFunction<UserSettings, Error, UserSettings>
}

export function SettingsPanel({ saved, saveFn }: SettingsPanelProps) {
  const { theme, setTheme } = useTheme()
  const [draft, setDraft] = useState<UserSettings>(saved)
  const [saving, setSaving] = useState(false)
  const isDirty = JSON.stringify(draft) !== JSON.stringify(saved)

  // Live preview reverts to whatever was applied when the page opened, not
  // to the saved row (the navbar toggle may disagree with the DB theme).
  const entryThemeRef = useRef(theme)
  // Only treat the saved accent as applied when something actually applied
  // it (boot wiring or a previous visit); otherwise the screen shows purple.
  const entryAccentRef = useRef(
    hasUserAccentOverride() ? saved.accent_color : "purple",
  )

  const revertPreview = useCallback(() => {
    setTheme(entryThemeRef.current)
    applyUserAccent(entryAccentRef.current)
  }, [setTheme])

  // Background refetches (e.g. after save) may change `saved`; never clobber
  // a dirty draft with them.
  useEffect(() => {
    if (!isDirty) setDraft(saved)
  }, [saved, isDirty])

  const isDirtyRef = useRef(isDirty)
  useEffect(() => {
    isDirtyRef.current = isDirty
  }, [isDirty])

  function updateDraft(patch: Partial<UserSettings>) {
    const next = { ...draft, ...patch }
    setDraft(next)
    if (patch.theme !== undefined && patch.theme !== draft.theme) {
      setTheme(patch.theme)
    }
    if (
      patch.accent_color !== undefined
      && patch.accent_color !== draft.accent_color
    ) {
      applyUserAccent(patch.accent_color)
    }
  }

  function cancelDraft() {
    setDraft(saved)
    revertPreview()
  }

  async function saveDraft(): Promise<boolean> {
    setSaving(true)
    try {
      const result = await saveFn(draft)
      entryThemeRef.current = result.theme
      entryAccentRef.current = result.accent_color
      toast.add({ type: "success", title: "Settings saved" })
      return true
    } catch (err) {
      toast.add({
        type: "error",
        title: "Failed to save settings",
        description: errorMessage(err),
      })
      return false
    } finally {
      setSaving(false)
    }
  }

  // Route-leave gate for a dirty draft, mirroring the canvas exit gate:
  // Save writes then continues, Discard reverts then continues.
  const [leaveGate, setLeaveGate] = useState<{
    proceed: () => void
    reset: () => void
  } | null>(null)
  const blocker = useBlocker({
    shouldBlockFn: () => isDirtyRef.current,
    enableBeforeUnload: true,
    withResolver: true,
  })
  const blockerRef = useRef(blocker)
  useEffect(() => {
    blockerRef.current = blocker
  }, [blocker])
  useEffect(() => {
    if (blocker.status !== "blocked") return
    setLeaveGate({
      proceed: () => blockerRef.current.proceed?.(),
      reset: () => blockerRef.current.reset?.(),
    })
  }, [blocker.status])

  async function handleSaveAndContinue() {
    const gate = leaveGate
    setLeaveGate(null)
    if (!gate) return
    const ok = await saveDraft()
    if (ok) {
      gate.proceed()
      return
    }
    gate.reset()
  }

  function handleDiscardAndContinue() {
    const gate = leaveGate
    setLeaveGate(null)
    cancelDraft()
    gate?.proceed()
  }

  function handleCancelLeave() {
    const gate = leaveGate
    setLeaveGate(null)
    gate?.reset()
  }

  async function handleSave() {
    await saveDraft()
  }

  return (
    <>
      <UnsavedChangesDialog
        open={leaveGate !== null}
        title="Unsaved settings changes"
        description="You changed settings that were not saved yet. Leaving without saving discards them."
        onSave={() => void handleSaveAndContinue()}
        onDiscard={handleDiscardAndContinue}
        onCancel={handleCancelLeave}
      />
      <main className="rounded-2xl bg-card p-8 border flex flex-col gap-5 xl:h-[53em] min-h-full xl:max-w-[1100px] w-full">
        <div className="flex justify-between min-w-full items-center">
          <div className="flex items-center gap-2.5">
            <SidebarTrigger />
            <Separator orientation="vertical" className="mr-2" />
            <header className="text-2xl font-semibold tracking-[-0.045em] text-balance sm:text-3xl text-primary font-special">
              Settings
            </header>
          </div>
        </div>
        <Separator />
        <div className="scrollbar-none flex-1 min-h-0 overflow-y-auto">
          <SettingsSections draft={draft} onPatch={updateDraft} />
        </div>
        <Separator className={"my-5"} />
        <footer
          className={cn(
            "flex items-center justify-between gap-2",
            "flex-col sm:flex-row",
          )}
        >
          <p
            aria-live="polite"
            className="italic min-h-5 text-sm text-muted-foreground"
          >
            {isDirty ? "Unsaved changes" : ""}
          </p>
          <div className="flex w-full gap-2 sm:w-auto">
            <Button
              variant="ghost"
              className="w-full sm:w-auto"
              disabled={!isDirty}
              onClick={cancelDraft}
            >
              Cancel
            </Button>
            <Button
              className="w-full sm:w-auto"
              disabled={!isDirty || saving}
              onClick={() => void handleSave()}
            >
              {saving && <Spinner className="size-4" />}
              Save
            </Button>
          </div>
        </footer>
      </main>
    </>
  )
}
