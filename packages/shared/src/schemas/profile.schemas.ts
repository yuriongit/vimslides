import z4 from "zod/v4"

/**
 * Person-name validation shared by the web forms (sign-up onboarding and
 * the settings Account section) and the API endpoints. The profiles
 * table's check constraints only cover length and trimming — the
 * character rules live here because Postgres regex cannot express
 * Unicode classes.
 */

export const PERSON_NAME_MAX_LENGTH = 50

/**
 * NFC-normalize, trim, and collapse inner whitespace runs to a single
 * space. The normalized value is what gets stored.
 */
export function normalizePersonName(raw: string): string {
  return raw.normalize("NFC").replace(/\s+/g, " ").trim()
}

/**
 * Must start with a Unicode letter; afterwards only letters, combining
 * marks, spaces, hyphens, periods, and straight/curly apostrophes.
 * Digits, emoji, other symbols, control and zero-width characters all
 * fail. Accepts "Zoë", "O'Brien", "Anne-Marie", "José María", "Nguyễn",
 * and a "Jr." last name.
 */
const PERSON_NAME_PATTERN = /^\p{L}[\p{L}\p{M} '’.-]*$/u

export const PersonNameSchema = z4
  .string()
  .transform(normalizePersonName)
  .refine(
    (value) => value.length >= 1 && value.length <= PERSON_NAME_MAX_LENGTH,
    { message: `Name must be 1 to ${PERSON_NAME_MAX_LENGTH} characters` },
  )
  .refine((value) => PERSON_NAME_PATTERN.test(value), {
    message:
      "Name must start with a letter and contain only letters, spaces, hyphens, periods, and apostrophes",
  })

export const ProfileSchema = z4.object({
  first_name: PersonNameSchema,
  last_name: PersonNameSchema,
})

export type ProfileNames = {
  first_name: string
  last_name: string
}

/**
 * Field-level validation for inline form errors: returns the first
 * problem with a name value, or null when it is valid (after
 * normalization).
 */
export function validatePersonName(value: string): string | null {
  const parsed = PersonNameSchema.safeParse(value)
  if (parsed.success) return null
  return parsed.error?.issues[0]?.message ?? "Invalid name"
}

/**
 * Field-level validation for the pair, for form gating: errors keyed by
 * field, or null when both are valid. Values are returned normalized.
 */
export function validateProfileNames(
  first: string,
  last: string,
): {
  errors: { first_name: string | null; last_name: string | null }
  names: ProfileNames | null
} {
  const firstError = validatePersonName(first)
  const lastError = validatePersonName(last)
  if (firstError || lastError) {
    return {
      errors: { first_name: firstError, last_name: lastError },
      names: null,
    }
  }
  return {
    errors: { first_name: null, last_name: null },
    names: {
      first_name: normalizePersonName(first),
      last_name: normalizePersonName(last),
    },
  }
}
