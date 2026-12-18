import type { UseMutateAsyncFunction } from "@tanstack/react-query"
import { useBlocker } from "@tanstack/react-router"
import type { ProfileNames, UserSettings } from "@vss/shared"
import { useCallback, useEffect, useRef, useState } from "react"
import { TableOfContents } from "@/components/ballmac/table-of-contents"
import { UnsavedChangesDialog } from "@/components/services/presentations/canvas/unsaved-changes-dialog"
import { AccountSection } from "@/components/services/settings/account-section"
import {
  SETTINGS_SECTION_IDS,
  SettingsSections,
} from "@/components/services/settings/settings-sections"
import { useTheme } from "@/components/theme-provider"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import type { ProfileView } from "@/hooks/use-profile"
import { applyUserAccent, hasUserAccentOverride } from "@/lib/user-accent"
import { errorMessage } from "@/utils/error-messages"

type SettingsPanelProps = {
  saved: UserSettings
  saveFn: UseMutateAsyncFunction<UserSettings, Error, UserSettings>
  /** The signed-in user's names; nulls mean none are set yet. */
  profileNames: ProfileView
  saveProfileFn: UseMutateAsyncFunction<ProfileNames, Error, ProfileNames>
}

/** Jump links for the "On this page" rail, mirroring the docs viewer. */
const TOC_ITEMS = [
  { id: SETTINGS_SECTION_IDS[0], title: "Account", level: 2 },
  { id: SETTINGS_SECTION_IDS[1], title: "Appearance", level: 2 },
  { id: SETTINGS_SECTION_IDS[2], title: "Editor", level: 2 },
  { id: SETTINGS_SECTION_IDS[3], title: "Presentations", level: 2 },
]

export function SettingsPanel({
  saved,
  saveFn,
  profileNames,
  saveProfileFn,
}: SettingsPanelProps) {
  const { theme, setTheme } = useTheme()
  const [draft, setDraft] = useState<UserSettings>(saved)
  const [saving, setSaving] = useState(false)
  const isDirty = JSON.stringify(draft) !== JSON.stringify(saved)
  // The inner scroller: watched by the table-of-contents scroll spy and
  // scrolled by its links.
  const scrollRef = useRef<HTMLDivElement>(null)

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
    <div>
      <UnsavedChangesDialog
        open={leaveGate !== null}
        title="Unsaved settings changes"
        description="You changed settings that were not saved yet. Leaving without saving discards them."
        onSave={() => void handleSaveAndContinue()}
        onDiscard={handleDiscardAndContinue}
        onCancel={handleCancelLeave}
      />
      <div className="flex justify-center w-full">
        <div className="flex max-h-[min(53rem,calc(100svh-9rem))] min-h-0 w-full max-w-5xl flex-col rounded-2xl border bg-card p-8">
          <header className="flex flex-col gap-1 pb-6">
            <h1 className="text-2xl font-semibold tracking-[-0.045em] text-primary font-special sm:text-3xl">
              Settings
            </h1>
            <p className="text-sm text-muted-foreground">
              Personalize how VimSlides looks and edits. Changes apply live and
              save to your account.
            </p>
          </header>
          <div className="flex min-h-0 flex-1 gap-8">
            <div
              ref={scrollRef}
              className="scrollbar-none min-h-0 w-full flex-1 overflow-y-auto pr-1"
            >
              <div className="flex flex-col gap-9">
                <AccountSection
                  savedNames={profileNames}
                  saveFn={saveProfileFn}
                />
                <SettingsSections draft={draft} onPatch={updateDraft} />
              </div>
            </div>
            <aside className="hidden w-40 shrink-0 xl:block">
              <TableOfContents
                items={TOC_ITEMS}
                container={scrollRef}
                offset={24}
              />
            </aside>
          </div>
          <footer className="mt-5 flex flex-col items-center justify-between gap-2 border-t pt-4 sm:flex-row">
            <p
              aria-live="polite"
              className="flex min-h-5 items-center gap-2 text-sm text-muted-foreground"
            >
              {isDirty && (
                <>
                  <span
                    aria-hidden="true"
                    className="size-1.5 rounded-full bg-primary"
                  />
                  Unsaved changes
                </>
              )}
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
        </div>
      </div>
    </div>
  )
}
