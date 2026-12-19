export interface PresetColor {
  label: string
  textClass: string
  bgClass: string
}

/**
 * The shared color palette: toolbar swatches, the style bar, and the
 * `:color` / `:bg <1-15>` palette aliases (THEME_COLOR_ALIASES in
 * use-vim-slides mirrors these numbers) all draw from this list.
 */
export const PRESET_COLORS: PresetColor[] = [
  { label: "1", textClass: "text-foreground", bgClass: "bg-foreground" },
  {
    label: "2",
    textClass: "text-muted-foreground",
    bgClass: "bg-muted-foreground",
  },
  { label: "3", textClass: "text-accent", bgClass: "bg-accent" },
  { label: "4", textClass: "text-destructive", bgClass: "bg-destructive" },
  { label: "5", textClass: "text-chart-1", bgClass: "bg-chart-1" },
  { label: "6", textClass: "text-chart-2", bgClass: "bg-chart-2" },
  { label: "7", textClass: "text-chart-3", bgClass: "bg-chart-3" },
  { label: "8", textClass: "text-chart-4", bgClass: "bg-chart-4" },
  { label: "9", textClass: "text-chart-5", bgClass: "bg-chart-5" },
  { label: "10", textClass: "text-chart-6", bgClass: "bg-chart-6" },
  { label: "11", textClass: "text-chart-7", bgClass: "bg-chart-7" },
  { label: "12", textClass: "text-chart-8", bgClass: "bg-chart-8" },
  { label: "13", textClass: "text-chart-9", bgClass: "bg-chart-9" },
  { label: "14", textClass: "text-chart-10", bgClass: "bg-chart-10" },
  { label: "15", textClass: "text-chart-11", bgClass: "bg-chart-11" },
]
