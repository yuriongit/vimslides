import type { UserSettings } from "@vss/shared"

// Catppuccin pairs per accent option; `purple` mirrors the tokens in
// src/index.css and is treated as "no override".
const ACCENT_PAIRS: Record<
  UserSettings["accent_color"],
  { light: string; dark: string }
> = {
  purple: { light: "#8839ef", dark: "#cba6f7" },
  blue: { light: "#1e66f5", dark: "#89b4fa" },
  green: { light: "#40a02b", dark: "#a6e3a1" },
  peach: { light: "#fe640b", dark: "#fab387" },
  pink: { light: "#ea76cb", dark: "#f5c2e7" },
  teal: { light: "#179299", dark: "#94e2d5" },
}

const ACCENT_STYLE_ID = "vimslides-user-accent"
const ACCENT_VARS = [
  "--primary",
  "--ring",
  "--sidebar-primary",
  "--sidebar-ring",
]

/**
 * Apply the user's accent color by overriding the primary/ring tokens with a
 * scoped style tag. `null` (or "purple", the token default) removes the
 * override. A style tag keeps light and dark pairs distinct, which inline
 * styles on <html> cannot.
 */
export function applyUserAccent(accent: UserSettings["accent_color"] | null) {
  const existing = document.getElementById(ACCENT_STYLE_ID)
  if (accent === null || accent === "purple") {
    existing?.remove()
    return
  }
  const pair = ACCENT_PAIRS[accent]
  const light = ACCENT_VARS.map((v) => `${v}:${pair.light}`).join(";")
  const dark = ACCENT_VARS.map((v) => `${v}:${pair.dark}`).join(";")
  const tag = existing ?? document.createElement("style")
  tag.id = ACCENT_STYLE_ID
  tag.textContent = `:root{${light}}.dark{${dark}}`
  if (!existing) document.head.append(tag)
}

/** True when a non-default accent is currently applied. */
export function hasUserAccentOverride() {
  return document.getElementById(ACCENT_STYLE_ID) !== null
}
