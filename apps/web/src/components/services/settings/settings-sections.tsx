import type { UserSettings } from "@vss/shared"
import { cn } from "cn"
import {
  Check,
  LayoutGrid,
  type LucideIcon,
  Palette,
  SlidersHorizontal,
} from "lucide-react"
import { RadioGroup, RadioGroupItem } from "@/components/ballmac/radio-group"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ballmac/select"
import { Switch } from "@/components/ballmac/switch"
import { ToggleGroup, ToggleGroupItem } from "@/components/ballmac/toggle-group"

/** Section ids double as the sidebar scroll-spy anchors. */
export const SETTINGS_SECTION_IDS = [
  "settings-account",
  "settings-appearance",
  "settings-editor",
  "settings-presentations",
] as const

type SettingsPatch = (patch: Partial<UserSettings>) => void

type SettingsSectionsProps = {
  draft: UserSettings
  onPatch: SettingsPatch
}

// Decorative mini UI mock colors, Catppuccin light/dark panel tones.
const MOCK = {
  lightBg: "#eff1f5",
  lightPanel: "#e6e9ef",
  lightBar: "#bcc0cc",
  darkBg: "#1e1e2e",
  darkPanel: "#181825",
  darkBar: "#45475a",
} as const

function ThemeMock({ kind }: { kind: UserSettings["theme"] }) {
  if (kind === "system") {
    return (
      <div aria-hidden="true" className="flex w-full gap-1">
        <ThemeMock kind="light" />
        <ThemeMock kind="dark" />
      </div>
    )
  }
  const palette =
    kind === "light"
      ? { bg: MOCK.lightBg, panel: MOCK.lightPanel, bar: MOCK.lightBar }
      : { bg: MOCK.darkBg, panel: MOCK.darkPanel, bar: MOCK.darkBar }
  return (
    <div
      aria-hidden="true"
      className="flex w-full flex-col gap-1 rounded-md p-1.5"
      style={{ backgroundColor: palette.bg }}
    >
      <div
        className="flex flex-col gap-1 rounded-sm p-1.5"
        style={{ backgroundColor: palette.panel }}
      >
        <span
          className="h-1 w-3/5 rounded-full"
          style={{ backgroundColor: palette.bar }}
        />
        <span
          className="h-1 w-4/5 rounded-full"
          style={{ backgroundColor: palette.bar }}
        />
        <span
          className="h-1 w-2/5 rounded-full"
          style={{ backgroundColor: palette.bar }}
        />
      </div>
    </div>
  )
}

const THEME_OPTIONS: {
  value: UserSettings["theme"]
  label: string
}[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
]

const ACCENT_OPTIONS: {
  value: UserSettings["accent_color"]
  color: string
  label: string
}[] = [
  { value: "purple", color: "#8839ef", label: "Purple" },
  { value: "blue", color: "#1e66f5", label: "Blue" },
  { value: "green", color: "#40a02b", label: "Green" },
  { value: "peach", color: "#fe640b", label: "Peach" },
  { value: "pink", color: "#ea76cb", label: "Pink" },
  { value: "teal", color: "#179299", label: "Teal" },
]

/** One settings row: bold label + muted description left, control right-aligned. */
export function SettingRow({
  label,
  description,
  htmlFor,
  children,
}: {
  label: string
  description: string
  htmlFor?: string
  children: React.ReactNode
}) {
  return (
    <div className="grid gap-3 px-5 py-4 md:grid-cols-[20rem_1fr] md:gap-6">
      <div className="flex flex-col gap-0.5">
        {htmlFor ? (
          <label htmlFor={htmlFor} className="text-sm font-medium">
            {label}
          </label>
        ) : (
          <span className="text-sm font-medium">{label}</span>
        )}
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      <div className="flex items-center justify-end">{children}</div>
    </div>
  )
}

/** Bold group heading with a muted description below it. */
export function GroupHeader({
  id,
  title,
  description,
  icon: Icon,
}: {
  id: string
  title: string
  description: string
  icon?: LucideIcon
}) {
  return (
    <header className="flex flex-col gap-2.5">
      <div className="flex items-center gap-2 border-b border-border pb-2">
        {Icon && (
          <Icon aria-hidden="true" className="size-4 text-muted-foreground" />
        )}
        <h2
          id={id}
          className="text-xl font-semibold tracking-tight text-foreground"
        >
          {title}
        </h2>
      </div>
      <p className="text-sm text-muted-foreground">{description}</p>
    </header>
  )
}

function ThemePicker({ draft, onPatch }: SettingsSectionsProps) {
  return (
    <RadioGroup
      value={draft.theme}
      onValueChange={(value) => {
        if (THEME_OPTIONS.some((option) => option.value === value)) {
          onPatch({ theme: value as UserSettings["theme"] })
        }
      }}
      aria-label="Theme"
      className="grid w-full max-w-md grid-cols-3 gap-3"
    >
      {THEME_OPTIONS.map((option) => (
        // biome-ignore lint/a11y/noLabelWithoutControl: the RadioGroupItem below renders the Base UI radio control inside this label
        <label key={option.value} className="cursor-pointer">
          <div
            className={cn(
              "flex flex-col gap-2 rounded-lg border bg-card p-2 transition-[border-color,box-shadow]",
              "has-[[data-checked]]:border-primary has-[[data-checked]]:ring-2 has-[[data-checked]]:ring-ring/30",
              "hover:border-muted-foreground/40 has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50",
            )}
          >
            <ThemeMock kind={option.value} />
            <span className="flex items-center justify-center gap-1.5">
              <RadioGroupItem value={option.value} aria-label={option.label} />
              <span className="text-sm font-medium">{option.label}</span>
            </span>
          </div>
        </label>
      ))}
    </RadioGroup>
  )
}

function AccentPicker({ draft, onPatch }: SettingsSectionsProps) {
  return (
    <fieldset className="flex min-w-0 gap-2.5 mr-1">
      <legend className="sr-only">Accent color</legend>
      {ACCENT_OPTIONS.map((option) => {
        const selected = draft.accent_color === option.value
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            aria-label={`${option.label} accent`}
            onClick={() => onPatch({ accent_color: option.value })}
            className={cn(
              "flex size-5 items-center justify-center rounded-full outline-none transition-shadow",
              "focus-visible:ring-[3px] focus-visible:ring-ring/50",
              selected
                && "ring-2 ring-ring ring-offset-2 ring-offset-background",
            )}
            style={{ backgroundColor: option.color }}
          >
            {selected && (
              <Check
                aria-hidden="true"
                className="size-3.5 text-white drop-shadow-sm"
              />
            )}
          </button>
        )
      })}
    </fieldset>
  )
}

function DefaultOrderPicker({ draft, onPatch }: SettingsSectionsProps) {
  return (
    <div className="flex gap-2">
      <Select
        value={draft.default_order_key}
        onValueChange={(value) => {
          if (value === "lastModified" || value === "createdAt") {
            onPatch({ default_order_key: value })
          }
        }}
      >
        <SelectTrigger
          id="settings-order-key"
          aria-label="Order presentations by"
          className="min-w-36 text-xs"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem className="text-xs" value="lastModified">
            Last modified
          </SelectItem>
          <SelectItem className="text-xs" value="createdAt">
            Created
          </SelectItem>
        </SelectContent>
      </Select>
      <Select
        value={draft.default_order_direction}
        onValueChange={(value) => {
          if (value === "asc" || value === "desc") {
            onPatch({ default_order_direction: value })
          }
        }}
      >
        <SelectTrigger
          id="settings-order-direction"
          aria-label="Order direction"
          className="min-w-32 text-xs"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem className="text-xs" value="desc">
            Most recent
          </SelectItem>
          <SelectItem className="text-xs" value="asc">
            Least recent
          </SelectItem>
        </SelectContent>
      </Select>
    </div>
  )
}

function DefaultViewPicker({ draft, onPatch }: SettingsSectionsProps) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      value={draft.default_view}
      size="sm"
      onValueChange={(value) => {
        if (value === "grid" || value === "list") {
          onPatch({ default_view: value })
        }
      }}
      aria-label="Default presentations view"
    >
      <ToggleGroupItem className="text-xs" value="grid" aria-label="Grid view">
        Grid
      </ToggleGroupItem>
      <ToggleGroupItem className="text-xs" value="list" aria-label="List view">
        List
      </ToggleGroupItem>
    </ToggleGroup>
  )
}

export function SettingsSections({ draft, onPatch }: SettingsSectionsProps) {
  return (
    <div className="flex flex-col gap-9">
      <section
        id={SETTINGS_SECTION_IDS[1]}
        aria-labelledby="settings-appearance-heading"
        className="flex scroll-mt-4 flex-col gap-4"
      >
        <GroupHeader
          id="settings-appearance-heading"
          title="Appearance"
          description="Customize how VimSlides looks on this device."
          icon={Palette}
        />
        <div className="overflow-hidden rounded-xl bg-primary/10 dark:bg-primary/5">
          <SettingRow
            label="Theme"
            description="Select the color scheme for the interface."
          >
            <ThemePicker draft={draft} onPatch={onPatch} />
          </SettingRow>
          <SettingRow
            label="Accent color"
            description="Used for primary actions, focus rings, and highlights."
          >
            <AccentPicker draft={draft} onPatch={onPatch} />
          </SettingRow>
        </div>
      </section>

      <section
        id={SETTINGS_SECTION_IDS[2]}
        aria-labelledby="settings-editor-heading"
        className="flex scroll-mt-4 flex-col gap-4"
      >
        <GroupHeader
          id="settings-editor-heading"
          title="Editor"
          description="Defaults for the canvas editor and its commands."
          icon={SlidersHorizontal}
        />
        <div className="overflow-hidden rounded-xl bg-primary/10 dark:bg-primary/5">
          <SettingRow
            label="Confirm before cloud writes"
            description="Ask before :w, :wq, and :x save changes to the cloud."
            htmlFor="settings-confirm-cloud-writes"
          >
            <Switch
              id="settings-confirm-cloud-writes"
              checked={draft.confirm_cloud_writes}
              onCheckedChange={(checked) =>
                onPatch({ confirm_cloud_writes: checked })
              }
            />
          </SettingRow>
          <SettingRow
            label="Show key hints"
            description="Display the which-key hint bar while composing motions and operators."
            htmlFor="settings-show-key-hints"
          >
            <Switch
              id="settings-show-key-hints"
              checked={draft.show_key_hints}
              onCheckedChange={(checked) =>
                onPatch({ show_key_hints: checked })
              }
            />
          </SettingRow>
          <SettingRow
            label="Use Mini-Vim in all input-areas"
            description="A basic set of Vim functionality in all input-areas: textareas, input fields, cmd bars. Note that textareas have further functionality to properly support it."
            htmlFor="settings-use-mini-vim"
          >
            <Switch
              id="settings-use-mini-vim"
              checked={draft.use_mini_vim}
              onCheckedChange={(checked) => onPatch({ use_mini_vim: checked })}
            />
          </SettingRow>
        </div>
      </section>

      <section
        id={SETTINGS_SECTION_IDS[3]}
        aria-labelledby="settings-presentations-heading"
        className="flex scroll-mt-4 flex-col gap-4"
      >
        <GroupHeader
          id="settings-presentations-heading"
          title="Presentations"
          description="Defaults for the presentations dashboard."
          icon={LayoutGrid}
        />
        <div className="overflow-hidden rounded-xl bg-primary/10 dark:bg-primary/5">
          <SettingRow
            label="Open sidebar by default"
            description="Show the dashboard sidebar when the presentations page loads."
            htmlFor="settings-sidebar-open"
          >
            <Switch
              id="settings-sidebar-open"
              checked={draft.sidebar_open}
              onCheckedChange={(checked) => onPatch({ sidebar_open: checked })}
            />
          </SettingRow>
          <SettingRow
            label="Default list order"
            description="Sort order used when the dashboard loads."
            htmlFor="settings-order-key"
          >
            <DefaultOrderPicker draft={draft} onPatch={onPatch} />
          </SettingRow>
          <SettingRow
            label="Default view"
            description="Layout used when the dashboard loads."
          >
            <DefaultViewPicker draft={draft} onPatch={onPatch} />
          </SettingRow>
        </div>
      </section>
    </div>
  )
}
