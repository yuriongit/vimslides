import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Italic,
  Minus,
  Plus,
} from "lucide-react"
import type { ReactNode } from "react"
import { useMemo, useRef } from "react"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import { resolveAdaptiveColor } from "@/lib/slide-layout"
import { cn } from "@/lib/utils"
import { KeyCap, PopupHeader } from "./popup-chrome"
import { PRESET_COLORS } from "./slide-palette"
import {
  type CanvasBox,
  clampImageSize,
  type ImageBox,
  isImageBox,
  isTextBox,
  type TextBox,
} from "./vim-slides.types"

/** Editor mutators the style actions need. */
export interface StyleActionContext {
  updateBox: (
    boxId: string,
    patch: Partial<TextBox> | Partial<ImageBox>,
    recordHistory?: boolean,
  ) => void
  setImageSize: (boxId: string, size: number) => void
}

interface StyleAction {
  id: string
  /** cmdk filter value; keywords add alias terms (ex commands). */
  value: string
  keywords?: string[]
  label: string
  /** The ex command that does the same thing, shown as a hint. */
  hint?: string
  group: string
  active?: boolean
  swatchClass?: string
  icon?: ReactNode
  run: () => void
}

type StyleActionFactory = (
  box: CanvasBox,
  ctx: StyleActionContext,
) => StyleAction[]

const clampFontSize = (size: number) => Math.max(10, Math.min(160, size))

function buildColorActions(
  box: TextBox,
  ctx: StyleActionContext,
): StyleAction[] {
  const resolved = resolveAdaptiveColor(box.color)
  return PRESET_COLORS.map((preset) => ({
    id: `color-${preset.label}`,
    value: `color ${preset.label}`,
    keywords: [`:color ${preset.textClass}`],
    label: `Color ${preset.label}`,
    hint: `:color ${preset.label}`,
    group: "Color",
    active: resolved === preset.textClass,
    swatchClass: preset.bgClass,
    run: () => ctx.updateBox(box.id, { color: preset.textClass }),
  }))
}

const textStyleActions: StyleActionFactory = (box, ctx) => {
  if (!isTextBox(box)) return []
  return [
    {
      id: "bold",
      value: "bold",
      keywords: [":bold", "weight", "emphasis"],
      label: "Bold",
      hint: ":bold",
      group: "Type",
      active: !!box.bold,
      icon: <Bold className="h-3.5 w-3.5" />,
      run: () => ctx.updateBox(box.id, { bold: !box.bold }),
    },
    {
      id: "italic",
      value: "italic",
      keywords: [":italic", "slant", "emphasis"],
      label: "Italic",
      hint: ":italic",
      group: "Type",
      active: !!box.italic,
      icon: <Italic className="h-3.5 w-3.5" />,
      run: () => ctx.updateBox(box.id, { italic: !box.italic }),
    },
    ...(["left", "center", "right"] as const).map((dir) => ({
      id: `align-${dir}`,
      value: `align ${dir}`,
      keywords: [`:align ${dir}`, "justification"],
      label: `Align ${dir}`,
      hint: `:align ${dir}`,
      group: "Align",
      active: (box.align ?? "left") === dir,
      icon:
        dir === "left" ? (
          <AlignLeft className="h-3.5 w-3.5" />
        ) : dir === "center" ? (
          <AlignCenter className="h-3.5 w-3.5" />
        ) : (
          <AlignRight className="h-3.5 w-3.5" />
        ),
      run: () => ctx.updateBox(box.id, { align: dir }),
    })),
    ...buildColorActions(box, ctx),
    {
      id: "size-bigger",
      value: "size bigger larger grow",
      keywords: [":size +4", "font"],
      label: "Bigger",
      hint: ":size +4",
      group: "Size",
      icon: <Plus className="h-3.5 w-3.5" />,
      run: () =>
        ctx.updateBox(box.id, { fontSize: clampFontSize(box.fontSize + 4) }),
    },
    {
      id: "size-smaller",
      value: "size smaller shrink",
      keywords: [":size -4", "font"],
      label: "Smaller",
      hint: ":size -4",
      group: "Size",
      icon: <Minus className="h-3.5 w-3.5" />,
      run: () =>
        ctx.updateBox(box.id, { fontSize: clampFontSize(box.fontSize - 4) }),
    },
  ]
}

const imageStyleActions: StyleActionFactory = (box, ctx) => {
  if (!isImageBox(box)) return []
  return [
    {
      id: "size-bigger",
      value: "size bigger larger grow",
      keywords: [":size +10", "scale"],
      label: "Bigger",
      hint: ":size +10",
      group: "Size",
      icon: <Plus className="h-3.5 w-3.5" />,
      run: () => ctx.setImageSize(box.id, clampImageSize(box.size + 10)),
    },
    {
      id: "size-smaller",
      value: "size smaller shrink",
      keywords: [":size -10", "scale"],
      label: "Smaller",
      hint: ":size -10",
      group: "Size",
      icon: <Minus className="h-3.5 w-3.5" />,
      run: () => ctx.setImageSize(box.id, clampImageSize(box.size - 10)),
    },
  ]
}

/**
 * Per-box-type style action registry: a new box type plugs in by adding a
 * factory here; new actions are appended to a factory. The style bar
 * renders whatever the selected box's factory returns.
 */
const STYLE_ACTION_FACTORIES: Record<"text" | "image", StyleActionFactory> = {
  text: textStyleActions,
  image: imageStyleActions,
}

interface StyleBarProps {
  box: CanvasBox
  ctx: StyleActionContext
  /** Anchored inside the filmstrip area (filmstrip open) or floating. */
  overFilmstrip: boolean
  onClose: () => void
}

/**
 * Which-key style bar (`s` in BASE NORMAL): a compact, context-aware
 * command palette for stacking styles on the selected box. Stays open
 * across applications; closes on Esc.
 */
export function StyleBar({ box, ctx, overFilmstrip, onClose }: StyleBarProps) {
  const wrapperRef = useRef<HTMLDivElement>(null)
  const kind = isImageBox(box) ? "image" : "text"
  const actions = useMemo(
    () => STYLE_ACTION_FACTORIES[kind](box, ctx),
    [box, ctx, kind],
  )
  const groups = useMemo(() => {
    const map = new Map<string, StyleAction[]>()
    for (const action of actions) {
      const list = map.get(action.group)
      if (list) list.push(action)
      else map.set(action.group, [action])
    }
    return [...map.entries()]
  }, [actions])
  const refocusInput = () => {
    wrapperRef.current?.querySelector<HTMLInputElement>("input")?.focus()
  }
  return (
    <>
      {/* Transparent click-catcher: click-outside still dismisses. */}
      <div aria-hidden="true" onClick={onClose} className="absolute inset-0" />
      <div
        ref={wrapperRef}
        className={cn(
          "absolute left-3 z-40 w-[min(22rem,calc(100vw-1.5rem))] text-xs",
          overFilmstrip ? "bottom-3" : "bottom-14",
        )}
      >
        <div
          aria-hidden="true"
          className="absolute inset-0 rounded-xl bg-black/15 backdrop-blur-md"
        />
        {/* biome-ignore lint/a11y/noStaticElementInteractions: the popover owns keydown (Esc closes, vim keys suppressed while focus is inside); the cmdk input inside is the real focus target */}
        <div
          className="animate-vim-whichkey relative"
          onKeyDown={(e) => {
            // While focus is inside the bar, it owns the keyboard: Esc closes
            // it, everything else stays out of the vim editor behind it.
            e.stopPropagation()
            if (e.key === "Escape") onClose()
          }}
        >
          <Command
            loop
            className="rounded-xl border border-border/60 bg-popover/70 shadow-lg backdrop-blur-md"
          >
            <div className="px-2 pt-2">
              <PopupHeader
                title="Styles"
                trailing={
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <KeyCap className="px-1 py-0 text-[10px]">Esc</KeyCap>
                    <span>closes</span>
                  </span>
                }
              />
            </div>
            <CommandInput
              autoFocus
              placeholder="Filter styles…"
              className="h-7 text-xs"
            />
            <CommandList className="max-h-56 text-xs">
              <CommandEmpty>No matching styles.</CommandEmpty>
              {groups.map(([group, groupActions]) => (
                <CommandGroup
                  key={group}
                  heading={group}
                  // Vertical breathing room between rows so highlighted
                  // (selected) rows never merge into one blob. cmdk nests
                  // the items in an inner [cmdk-group-items] container.
                  className="[&_[cmdk-group-items]]:flex [&_[cmdk-group-items]]:flex-col [&_[cmdk-group-items]]:gap-1"
                >
                  {groupActions.map((action) => (
                    <CommandItem
                      key={action.id}
                      value={action.value}
                      keywords={action.keywords}
                      data-checked={action.active ? "true" : undefined}
                      className={cn(
                        action.active
                          && "bg-secondary text-secondary-foreground",
                      )}
                      onSelect={() => {
                        action.run()
                        refocusInput()
                      }}
                    >
                      {action.swatchClass ? (
                        <span
                          className={cn(
                            "h-3.5 w-3.5 shrink-0 rounded-sm border border-border",
                            action.swatchClass,
                            action.active
                              && "ring-2 ring-primary ring-offset-1 ring-offset-popover",
                          )}
                        />
                      ) : (
                        (action.icon ?? null)
                      )}
                      <span className="min-w-0 flex-1 truncate">
                        {action.label}
                      </span>
                      {action.hint
                      // Fixed-width column: the colons line up across rows.
                      && (
                        <span className="w-24 shrink-0 text-left font-mono text-[11px] text-muted-foreground">
                          {action.hint}
                        </span>
                      )}
                    </CommandItem>
                  ))}
                </CommandGroup>
              ))}
            </CommandList>
          </Command>
        </div>
      </div>
    </>
  )
}
