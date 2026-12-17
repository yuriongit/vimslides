import type { UseMutateAsyncFunction } from "@tanstack/react-query"
import { type ProfileNames, validateProfileNames } from "@vss/shared"
import { UserRound } from "lucide-react"
import { useEffect, useState } from "react"
import {
  GroupHeader,
  SETTINGS_SECTION_IDS,
} from "@/components/services/settings/settings-sections"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import { useNameFields } from "@/hooks/use-name-fields"
import type { ProfileView } from "@/hooks/use-profile"
import { errorMessage } from "@/utils/error-messages"

type AccountSectionProps = {
  /** Current saved names; nulls mean the user has not set names yet. */
  savedNames: ProfileView
  saveFn: UseMutateAsyncFunction<ProfileNames, Error, ProfileNames>
}

/**
 * Account settings: first and last name. Self-contained on purpose — its
 * save path is separate from the user-settings draft, and email, password,
 * avatar, and account deletion will join this section later without a
 * rewrite.
 */
export function AccountSection({ savedNames, saveFn }: AccountSectionProps) {
  const names = useNameFields(
    savedNames.first_name ?? "",
    savedNames.last_name ?? "",
  )
  const [saving, setSaving] = useState(false)

  // Background refetches (or a just-completed save) change `savedNames`;
  // never clobber a dirty draft with them.
  const savedFirst = savedNames.first_name ?? ""
  const savedLast = savedNames.last_name ?? ""
  const isDirty = names.firstName !== savedFirst || names.lastName !== savedLast
  useEffect(() => {
    if (!isDirty) names.reset(savedFirst, savedLast)
  }, [savedFirst, savedLast, isDirty, names.reset])

  const canSave = names.isValid && isDirty && !saving

  async function handleSave() {
    names.markAllTouched()
    const validated = validateProfileNames(names.firstName, names.lastName)
    if (!validated.names) return
    setSaving(true)
    try {
      await saveFn(validated.names)
      toast.add({ type: "success", title: "Name saved" })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Failed to save name",
        description: errorMessage(err),
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <section
      id={SETTINGS_SECTION_IDS[0]}
      aria-labelledby="settings-account-heading"
      className="flex scroll-mt-4 flex-col gap-4"
    >
      <GroupHeader
        id="settings-account-heading"
        title="Account"
        description="How your account appears across VimSlides."
        icon={UserRound}
      />
      <div className="overflow-hidden rounded-xl bg-primary/10 dark:bg-primary/5">
        <div className="grid gap-3 px-5 py-4 md:grid-cols-[20rem_1fr] md:gap-6">
          <div className="flex flex-col gap-0.5">
            <label
              htmlFor="settings-first-name"
              className="text-sm font-medium"
            >
              First name
            </label>
            <p className="text-sm text-muted-foreground">
              Shown with your last name wherever your account appears.
            </p>
          </div>
          <div className="flex flex-col justify-end gap-1.5">
            <Input
              id="settings-first-name"
              autoComplete="given-name"
              placeholder="Zoë"
              value={names.firstName}
              onChange={(e) => names.changeFirst(e.target.value)}
              onBlur={names.blurFirst}
              aria-invalid={names.showFirstError}
              className="bg-background"
            />
            {names.showFirstError && (
              <p className="text-sm text-red-500" role="alert">
                {names.firstError}
              </p>
            )}
          </div>
        </div>
        <div className="grid gap-3 px-5 py-4 md:grid-cols-[20rem_1fr] md:gap-6">
          <div className="flex flex-col gap-0.5">
            <label htmlFor="settings-last-name" className="text-sm font-medium">
              Last name
            </label>
            <p className="text-sm text-muted-foreground">
              Letters, spaces, hyphens, periods, and apostrophes.
            </p>
          </div>
          <div className="flex flex-col justify-end gap-1.5">
            <Input
              id="settings-last-name"
              autoComplete="family-name"
              placeholder="O'Brien"
              value={names.lastName}
              onChange={(e) => names.changeLast(e.target.value)}
              onBlur={names.blurLast}
              aria-invalid={names.showLastError}
              className="bg-background"
            />
            {names.showLastError && (
              <p className="text-sm text-red-500" role="alert">
                {names.lastError}
              </p>
            )}
          </div>
        </div>
      </div>
      <div className="flex justify-end">
        <Button disabled={!canSave} onClick={() => void handleSave()}>
          {saving && <Spinner className="size-4" />}
          Save name
        </Button>
      </div>
    </section>
  )
}
