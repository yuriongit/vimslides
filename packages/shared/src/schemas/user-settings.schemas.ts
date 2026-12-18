import z4 from "zod/v4"
import {
  PRESENTATION_ORDER_DIRECTIONS,
  PRESENTATION_ORDER_KEYS,
} from "./presentations-order.schemas"

export const USER_SETTINGS_THEMES = ["light", "dark", "system"] as const
export const USER_SETTINGS_ACCENT_COLORS = [
  "purple",
  "blue",
  "green",
  "peach",
  "pink",
  "teal",
] as const
export const USER_SETTINGS_VIEWS = ["grid", "list"] as const

// Field names mirror the `user_settings` table columns so the row, the API
// body, and the web draft state stay one shape everywhere.
export const UserSettingsSchema = z4.object({
  theme: z4.enum(USER_SETTINGS_THEMES),
  accent_color: z4.enum(USER_SETTINGS_ACCENT_COLORS),
  confirm_cloud_writes: z4.boolean(),
  show_key_hints: z4.boolean(),
  use_mini_vim: z4.boolean(),
  sidebar_open: z4.boolean(),
  default_order_key: z4.enum(PRESENTATION_ORDER_KEYS),
  default_order_direction: z4.enum(PRESENTATION_ORDER_DIRECTIONS),
  default_view: z4.enum(USER_SETTINGS_VIEWS),
})

export type UserSettings = z4.infer<typeof UserSettingsSchema>

// Mirrors the table column defaults; the API serves these when the user has
// no row yet, so defaults behave like a saved row end to end.
export const USER_SETTINGS_DEFAULTS: UserSettings = {
  theme: "system",
  accent_color: "purple",
  confirm_cloud_writes: true,
  show_key_hints: true,
  use_mini_vim: false,
  sidebar_open: true,
  default_order_key: "lastModified",
  default_order_direction: "desc",
  default_view: "grid",
}
