import { validatePersonName } from "@vss/shared"
import { useCallback, useMemo, useState } from "react"

/**
 * Controlled first/last-name field state shared by the sign-up form and
 * the settings Account section: values, per-field validation from the
 * shared schema (recomputed per keystroke), and touched flags so inline
 * errors appear only after a field was interacted with (or the form was
 * submitted). Inputs use autoComplete given-name/family-name.
 */
export function useNameFields(initialFirst: string, initialLast: string) {
  const [firstName, setFirstName] = useState(initialFirst)
  const [lastName, setLastName] = useState(initialLast)
  const [touchedFirst, setTouchedFirst] = useState(false)
  const [touchedLast, setTouchedLast] = useState(false)

  const firstError = validatePersonName(firstName)
  const lastError = validatePersonName(lastName)
  const isValid = firstError === null && lastError === null

  const showFirstError = touchedFirst && firstError !== null
  const showLastError = touchedLast && lastError !== null

  const changeFirst = useCallback((value: string) => {
    setFirstName(value)
  }, [])
  const changeLast = useCallback((value: string) => {
    setLastName(value)
  }, [])
  const blurFirst = useCallback(() => setTouchedFirst(true), [])
  const blurLast = useCallback(() => setTouchedLast(true), [])

  /** Submit attempts reveal every error at once. */
  const markAllTouched = useCallback(() => {
    setTouchedFirst(true)
    setTouchedLast(true)
  }, [])

  const reset = useCallback((first: string, last: string) => {
    setFirstName(first)
    setLastName(last)
    setTouchedFirst(false)
    setTouchedLast(false)
  }, [])

  return useMemo(
    () => ({
      firstName,
      lastName,
      firstError,
      lastError,
      isValid,
      showFirstError,
      showLastError,
      changeFirst,
      changeLast,
      blurFirst,
      blurLast,
      markAllTouched,
      reset,
    }),
    [
      firstName,
      lastName,
      firstError,
      lastError,
      isValid,
      showFirstError,
      showLastError,
      changeFirst,
      changeLast,
      blurFirst,
      blurLast,
      markAllTouched,
      reset,
    ],
  )
}

export type NameFields = ReturnType<typeof useNameFields>
