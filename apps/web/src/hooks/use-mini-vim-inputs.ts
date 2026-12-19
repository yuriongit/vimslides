import { useEffect } from "react"
import {
  BRACKET_OBJECTS,
  bracketObjectBounds,
  firstNonBlank,
  quoteObjectBounds,
  vimGetRegister,
  vimYankRegister,
  wordBackward,
  wordEnd,
  wordForward,
  wordObjectBounds,
} from "@/lib/vim-text"

/**
 * Mini-Vim: a basic set of Vim keys for every input-area (text inputs,
 * textareas, cmd bars). Opt-in via the user's settings row.
 *
 * Modes: fields start in INSERT (normal typing). Esc switches to NORMAL,
 * where motion/operator keys work and unknown printable keys do nothing.
 * i/a/I/A/o/O return to INSERT. A second Esc in NORMAL is let through, so
 * overlays (sheets, dialogs, cmd bars) still close on it — but first it
 * cancels any pending operator (Esc is vim's operator cancel).
 *
 * Operators d/c/y take motions (w b e 0 ^ $ gg G), text objects (iw aw and
 * quote/bracket pairs like di" da( ci'), and double for linewise (dd cc yy).
 * Newline/buffer commands (gg G j k dd cc o O J) are textarea-only; single
 * line fields get their one-line equivalents (0 ^ $ D C S …) instead.
 *
 * Edits go through `document.execCommand` so they join the browser's native
 * undo stack and fire the input events React's controlled fields listen to;
 * a value-setter fallback covers engines without execCommand support. The
 * canvas editor's overlay textarea is excluded ([data-no-minivim]) because
 * it already runs the full vim engine.
 */

type MiniVimMode = "insert" | "normal" | "visual"

type Operator = "d" | "c" | "y"

/** Multi-key sequences: operator chains, i/a text objects, g prefixes. */
type Pending =
  | { type: "op"; op: Operator }
  | { type: "object"; op: Operator; around: boolean }
  | { type: "g"; op?: Operator }

interface FieldState {
  mode: MiniVimMode
  pending: Pending | null
  /**
   * VISUAL mode selection. Charwise selections are INCLUSIVE of the active
   * character (vim semantics), so the DOM selection end is cursor + 1.
   */
  visual: {
    anchor: number
    cursor: number
    linewise: boolean
  } | null
}

const TEXT_INPUT_TYPES = new Set([
  "text",
  "search",
  "email",
  "url",
  "password",
  "tel",
])

/**
 * Pure modifier/dead keydowns are never commands — and crucially, they fire
 * *before* the shifted key of a combo (the Shift of `$`/`^`/`(`/`G`). If
 * they fell through to the dispatcher they would consume pending operators,
 * breaking every `c$`-style shifted chain.
 */
const NON_COMMAND_KEYS = new Set([
  "Shift",
  "Control",
  "Alt",
  "Meta",
  "AltGraph",
  "CapsLock",
  "NumLock",
  "ScrollLock",
  "OS",
  "Dead",
  "Process",
  "Unidentified",
])

type TextField = HTMLInputElement | HTMLTextAreaElement

function isMiniVimField(target: EventTarget | null): target is TextField {
  if (!(target instanceof HTMLElement)) return false
  if (target.closest("[data-no-minivim]")) return false
  if (target instanceof HTMLTextAreaElement) return true
  return target instanceof HTMLInputElement && TEXT_INPUT_TYPES.has(target.type)
}

// --- value / cursor helpers -------------------------------------------------

function cursorOf(field: TextField): number {
  return field.selectionStart ?? field.value.length
}

function moveCursor(field: TextField, pos: number) {
  field.setSelectionRange(pos, pos)
}

function lineBounds(value: string, pos: number) {
  const start = value.lastIndexOf("\n", pos - 1) + 1
  const next = value.indexOf("\n", pos)
  const end = next === -1 ? value.length : next
  return { start, end }
}

// --- word motions ------------------------------------------------------------
// Shared with the canvas ex-command line: see src/lib/vim-text.ts.

// --- edit primitives ----------------------------------------------------------

/**
 * execCommand edits fire native input events (React controlled fields stay
 * in sync) and land on the native undo stack, so `u` steps through both
 * mini-vim edits and typed text uniformly.
 */
function deleteRange(field: TextField, from: number, to: number) {
  if (to <= from) return
  field.setSelectionRange(from, to)
  if (!document.execCommand("delete")) {
    fallbackReplace(
      field,
      field.value.slice(0, from) + field.value.slice(to),
      from,
    )
  }
  field.setSelectionRange(from, from)
}

function insertText(field: TextField, pos: number, text: string) {
  field.setSelectionRange(pos, pos)
  if (!document.execCommand("insertText", false, text)) {
    fallbackReplace(
      field,
      field.value.slice(0, pos) + text + field.value.slice(pos),
      pos + text.length,
    )
    return
  }
  field.setSelectionRange(pos + text.length, pos + text.length)
}

/** Value replacement without execCommand: bypass React's value tracker so the
 * dispatched input event still updates controlled state. */
function fallbackReplace(field: TextField, value: string, cursor: number) {
  const proto =
    field instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set
  if (setter) setter.call(field, value)
  else field.value = value
  field.setSelectionRange(cursor, cursor)
  field.dispatchEvent(new Event("input", { bubbles: true }))
}

// --- the hook -----------------------------------------------------------------

export function useMiniVimInputs(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return

    const states = new WeakMap<TextField, FieldState>()
    // Iteratable registry of NORMAL-mode fields so disabling the setting can
    // clean up their attribute (a WeakMap alone can't be walked).
    const normalFields = new Set<TextField>()

    // --- NORMAL-mode block cursor ---------------------------------------------
    // Inputs cannot render a block caret, so a fixed-position overlay is
    // placed at the caret's pixel coordinates, measured with a hidden mirror
    // of the field's styles (the same approach the canvas cursor uses).
    let caretEl: HTMLDivElement | null = null
    let activeNormalField: TextField | null = null
    let caretRaf = 0
    let blinkTimer: number | undefined
    let measureCtx: CanvasRenderingContext2D | null = null

    // Copied so the mirror wraps text exactly like the real field.
    const MIRROR_PROPS = [
      "box-sizing",
      "width",
      "padding-top",
      "padding-right",
      "padding-bottom",
      "padding-left",
      "font-family",
      "font-size",
      "font-weight",
      "font-style",
      "letter-spacing",
      "line-height",
      "text-transform",
      "text-indent",
      "word-spacing",
      "white-space",
      "word-break",
      "overflow-wrap",
      "direction",
    ] as const

    function ensureCaretEl(): HTMLDivElement {
      if (caretEl?.isConnected) return caretEl
      caretEl = document.createElement("div")
      caretEl.className = "minivim-caret"
      document.body.append(caretEl)
      return caretEl
    }
    function hideCaret() {
      if (caretEl) caretEl.dataset.visible = "false"
    }

    /** Caret pixel coordinates relative to the field's border box. */
    function measureCaret(field: TextField) {
      const computed = window.getComputedStyle(field)
      const value = field.value
      const pos = cursorOf(field)

      const mirror = document.createElement("div")
      for (const prop of MIRROR_PROPS) {
        mirror.style.setProperty(prop, computed.getPropertyValue(prop))
      }
      mirror.style.borderWidth = "0"
      mirror.style.position = "absolute"
      mirror.style.visibility = "hidden"
      mirror.style.left = "-9999px"
      mirror.style.top = "0"
      mirror.style.overflow = "hidden"
      mirror.style.width = `${field.clientWidth}px`
      if (field instanceof HTMLInputElement) mirror.style.whiteSpace = "pre"
      document.body.append(mirror)

      const before = document.createTextNode(value.slice(0, pos))
      const marker = document.createElement("span")
      marker.textContent = ""
      mirror.append(before, marker)

      // offsetLeft is measured from the mirror's border edge (its borders
      // are zeroed), so re-add the field's own border, then clamp into the
      // visible content area.
      const borderLeft = Number.parseFloat(computed.borderLeftWidth) || 0
      const borderTop = Number.parseFloat(computed.borderTopWidth) || 0
      const left = Math.min(
        Math.max(marker.offsetLeft - field.scrollLeft + borderLeft, 0),
        Math.max(field.clientWidth - 1, 0),
      )

      const fontSize = Number.parseFloat(computed.fontSize) || 16
      const lineHeight =
        Number.parseFloat(computed.lineHeight) || fontSize * 1.2

      // The block spans the character under the cursor, like vim's.
      if (!measureCtx) {
        measureCtx = document.createElement("canvas").getContext("2d")
      }
      let width = Math.max(4, fontSize * 0.5)
      let halfLeading = 0
      if (measureCtx) {
        measureCtx.font = `${computed.fontStyle} ${computed.fontWeight} ${computed.fontSize} ${computed.fontFamily}`
        width = Math.max(
          measureCtx.measureText(value.charAt(pos) || " ").width,
          4,
        )
        // Font content box (ascent + descent around the baseline): inline
        // markers ride on the content area, half-leading below the line
        // box top.
        const metrics = measureCtx.measureText("Hg")
        halfLeading =
          (lineHeight
            - (metrics.fontBoundingBoxAscent + metrics.fontBoundingBoxDescent))
          / 2
      }

      // The caret covers the text line box. Single-line inputs center
      // their line box vertically in the content box; textareas flow line
      // boxes from the top, where the marker's content-area offset is
      // half-leading below the line box top.
      const padTop = Number.parseFloat(computed.paddingTop) || 0
      const padBottom = Number.parseFloat(computed.paddingBottom) || 0
      let top: number
      if (field instanceof HTMLInputElement) {
        const innerHeight = field.clientHeight - padTop - padBottom
        top = borderTop + padTop + Math.max(0, (innerHeight - lineHeight) / 2)
      } else {
        top =
          marker.offsetTop
          - field.scrollTop
          + borderTop
          - Math.max(0, halfLeading)
      }
      const clampedTop = Math.min(
        Math.max(top, 0),
        Math.max(field.clientHeight - 1, 0),
      )

      mirror.remove()
      return { left, top: clampedTop, height: lineHeight, width }
    }

    function showCaret(field: TextField) {
      if (activeNormalField !== field) return
      const el = ensureCaretEl()
      const rect = field.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) {
        el.dataset.visible = "false"
        return
      }
      const wasHidden = el.dataset.visible !== "true"
      const m = measureCaret(field)
      el.style.left = `${rect.left + m.left}px`
      el.style.top = `${rect.top + m.top}px`
      el.style.width = `${m.width}px`
      el.style.height = `${m.height}px`
      if (wasHidden) {
        // Jump straight to the new position instead of gliding from a
        // stale one (e.g. a different field).
        el.style.transition = "none"
        requestAnimationFrame(() => {
          if (caretEl) caretEl.style.transition = ""
        })
      }
      el.dataset.visible = "true"
      // Blink only while idle, like the canvas box cursor: every movement
      // pauses the blink, a short idle brings it back.
      el.dataset.blink = "false"
      if (blinkTimer !== undefined) clearTimeout(blinkTimer)
      blinkTimer = window.setTimeout(() => {
        if (caretEl) caretEl.dataset.blink = "true"
      }, 500)
    }

    function scheduleShowCaret(field: TextField) {
      if (caretRaf) return
      caretRaf = requestAnimationFrame(() => {
        caretRaf = 0
        if (activeNormalField === field) showCaret(field)
      })
    }

    function setMode(field: TextField, state: FieldState, mode: MiniVimMode) {
      state.mode = mode
      state.pending = null
      // Leaving VISUAL collapses the selection onto the active cursor.
      if (state.visual && mode !== "visual") {
        const pos = state.visual.cursor
        state.visual = null
        field.setSelectionRange(pos, pos)
      }
      if (mode === "normal" || mode === "visual") {
        field.setAttribute("data-minivim", mode)
        normalFields.add(field)
        activeNormalField = field
        scheduleShowCaret(field)
      } else {
        field.removeAttribute("data-minivim")
        normalFields.delete(field)
        if (activeNormalField === field) {
          activeNormalField = null
          hideCaret()
        }
      }
    }

    function stateFor(field: TextField): FieldState {
      const existing = states.get(field)
      if (existing) return existing
      const created: FieldState = {
        mode: "insert",
        pending: null,
        visual: null,
      }
      states.set(field, created)
      return created
    }

    // --- VISUAL mode -------------------------------------------------------
    // The selection is the field's real DOM selection, so users see the
    // highlight; anchor and active cursor live in state (charwise ends are
    // inclusive, like vim, so the DOM end sits one past the active cursor).

    /** Real selection from the visual state. */
    function applyVisualSelection(field: TextField, state: FieldState) {
      const visual = state.visual
      if (!visual) return
      const { anchor, cursor, linewise } = visual
      const from = Math.min(anchor, cursor)
      const to = Math.max(anchor, cursor)
      let domFrom = from
      let domTo = linewise ? to : Math.min(to + 1, field.value.length)
      if (linewise) {
        if (field instanceof HTMLTextAreaElement) {
          domFrom = lineBounds(field.value, from).start
          domTo = lineBounds(field.value, to).end
        } else {
          domFrom = 0
          domTo = field.value.length
        }
      }
      field.setSelectionRange(
        domFrom,
        domTo,
        cursor >= anchor ? "forward" : "backward",
      )
    }

    /** Move the active end in VISUAL mode (never collapses the selection). */
    function setVisualCursor(field: TextField, state: FieldState, pos: number) {
      if (!state.visual) return
      state.visual.cursor = pos
      applyVisualSelection(field, state)
    }

    /**
     * The range a VISUAL operation covers. Charwise includes the active
     * character; linewise textareas include the trailing newline of the last
     * selected line (or the leading one on the buffer's last line) so no
     * empty line is left behind.
     */
    function visualOpRange(
      field: TextField,
      state: FieldState,
    ): { from: number; to: number; linewise: boolean } | null {
      if (!state.visual) return null
      const { anchor, cursor, linewise } = state.visual
      let from = Math.min(anchor, cursor)
      let to = Math.max(anchor, cursor)
      if (linewise) {
        if (field instanceof HTMLTextAreaElement) {
          from = lineBounds(field.value, from).start
          to = lineBounds(field.value, to).end
          if (to < field.value.length) to += 1
          else if (from > 0) from -= 1
        } else {
          from = 0
          to = field.value.length
        }
      } else {
        to = Math.min(to + 1, field.value.length)
      }
      return { from, to, linewise }
    }

    function visualDelete(
      field: TextField,
      state: FieldState,
      toMode: "normal" | "insert",
    ) {
      const range = visualOpRange(field, state)
      if (!range) return
      deleteRange(field, range.from, range.to)
      setMode(field, state, toMode)
    }

    function visualYank(field: TextField, state: FieldState) {
      const range = visualOpRange(field, state)
      if (!range) return
      yank(field.value.slice(range.from, range.to), range.linewise)
      setMode(field, state, "normal")
    }

    /** One key in VISUAL mode; motions extend the selection. */
    function handleVisualKey(
      field: TextField,
      state: FieldState,
      key: string,
    ): boolean {
      const value = field.value
      const multiline = field instanceof HTMLTextAreaElement
      const visual = state.visual
      if (!visual) return true
      const cursor = visual.cursor

      switch (key) {
        case "h":
        case "ArrowLeft":
        case "Backspace":
          setVisualCursor(field, state, Math.max(0, cursor - 1))
          return true
        case "l":
        case "ArrowRight":
        case " ":
          setVisualCursor(field, state, Math.min(value.length, cursor + 1))
          return true
        case "w":
          setVisualCursor(field, state, wordForward(value, cursor))
          return true
        case "b":
          setVisualCursor(field, state, wordBackward(value, cursor))
          return true
        case "e":
          setVisualCursor(field, state, wordEnd(value, cursor))
          return true
        case "0":
          setVisualCursor(field, state, lineBounds(value, cursor).start)
          return true
        case "^": {
          const { start } = lineBounds(value, cursor)
          setVisualCursor(field, state, firstNonBlank(value, start))
          return true
        }
        case "$": {
          const { start, end } = lineBounds(value, cursor)
          setVisualCursor(field, state, Math.max(start, end - 1))
          return true
        }
        case "G": {
          if (multiline) {
            const lastLineStart = value.lastIndexOf("\n") + 1
            setVisualCursor(field, state, firstNonBlank(value, lastLineStart))
          } else {
            setVisualCursor(field, state, Math.max(0, value.length - 1))
          }
          return true
        }
        case "j":
        case "k":
        case "ArrowUp":
        case "ArrowDown":
          if (multiline) {
            moveVisualVertical(
              field,
              key === "j" || key === "ArrowDown" ? 1 : -1,
              (pos) => setVisualCursor(field, state, pos),
            )
          }
          return true
        case "v": {
          visual.linewise = false
          applyVisualSelection(field, state)
          return true
        }
        case "V": {
          visual.linewise = true
          visual.anchor = multiline ? lineBounds(value, cursor).start : 0
          applyVisualSelection(field, state)
          return true
        }
        case "o": {
          // Swap the ends: the anchor becomes the active cursor.
          const anchor = visual.anchor
          visual.anchor = cursor
          visual.cursor = anchor
          applyVisualSelection(field, state)
          return true
        }
        case "d":
        case "x":
          visualDelete(field, state, "normal")
          return true
        case "y":
          visualYank(field, state)
          return true
        case "c":
        case "s":
          visualDelete(field, state, "insert")
          return true
        default:
          return false
      }
    }

    function writeClipboard(text: string) {
      try {
        void navigator.clipboard?.writeText(text).catch(() => {})
      } catch {
        // Clipboard may be unavailable (insecure context); register-only paste
        // still works.
      }
    }

    function yank(text: string, linewise: boolean) {
      vimYankRegister(text, linewise)
      writeClipboard(text)
    }

    function yankLineOrAll(field: TextField) {
      if (field instanceof HTMLTextAreaElement) {
        const { start, end } = lineBounds(field.value, cursorOf(field))
        yank(field.value.slice(start, end), true)
        return
      }
      yank(field.value, false)
    }

    function pasteRegister(field: TextField, before: boolean) {
      const reg = vimGetRegister()
      const text = reg?.text ?? ""
      if (!text) return
      const pos = cursorOf(field)
      if (reg?.linewise && field instanceof HTMLTextAreaElement) {
        const { start, end } = lineBounds(field.value, pos)
        if (before) {
          insertText(field, start, `${text}\n`)
          moveCursor(field, start)
        } else {
          insertText(field, end, `\n${text}`)
          moveCursor(field, end + 1 + firstNonBlank(text, 0))
        }
        return
      }
      // Charwise `p` pastes after the character under the block cursor
      // (so `xp` transposes); `P` pastes before it.
      const at = before ? pos : Math.min(pos + 1, field.value.length)
      insertText(field, at, text)
      moveCursor(field, before ? at : at + text.length)
    }

    /**
     * j/k in a textarea move one VISUAL line (wrapped rows count), keeping
     * the cursor's pixel column like vim. Logical-line movement would skip
     * whole wrapped rows, which feels like the cursor teleporting. One
     * mirror pass collects the pixel position of every caret index; input
     * content here is small, so the single reflow is cheap.
     */
    function moveVisualVertical(
      field: HTMLTextAreaElement,
      delta: number,
      settle: (pos: number) => void = (pos) => moveCursor(field, pos),
    ) {
      const value = field.value
      const n = value.length
      const pos = cursorOf(field)
      const computed = window.getComputedStyle(field)

      const mirror = document.createElement("div")
      for (const prop of MIRROR_PROPS) {
        mirror.style.setProperty(prop, computed.getPropertyValue(prop))
      }
      mirror.style.borderWidth = "0"
      mirror.style.position = "absolute"
      mirror.style.visibility = "hidden"
      mirror.style.left = "-9999px"
      mirror.style.top = "0"
      mirror.style.overflow = "hidden"
      mirror.style.width = `${field.clientWidth}px`
      document.body.append(mirror)

      // A marker span before each character: index i's offsets are the caret
      // coordinates of caret position i.
      const markers: HTMLSpanElement[] = []
      for (let i = 0; i <= n; i++) {
        if (i < n) mirror.append(document.createTextNode(value.charAt(i)))
        const marker = document.createElement("span")
        mirror.append(marker)
        markers.push(marker)
      }
      // One layout read covers every marker.
      const xs = markers.map((m) => m.offsetLeft)
      const ys = markers.map((m) => m.offsetTop)
      mirror.remove()

      const lineH =
        Number.parseFloat(computed.lineHeight)
        || Number.parseFloat(computed.fontSize) * 1.2
      const curX = xs[pos] ?? 0
      const targetY = (ys[pos] ?? 0) + lineH * delta

      // The visual line at targetY: pick the caret position on it whose
      // pixel column is closest to the current one (ties favor later
      // positions, i.e. the end of a shorter line).
      let best = -1
      let bestDx = Infinity
      for (let i = 0; i <= n; i++) {
        const y = ys[i] ?? Number.POSITIVE_INFINITY
        if (Math.abs(y - targetY) > lineH / 2) continue
        const dx = Math.abs((xs[i] ?? 0) - curX)
        if (dx < bestDx || (dx === bestDx && i > best)) {
          best = i
          bestDx = dx
        }
      }
      if (best === -1 || best === pos) return
      settle(best)
    }

    function deleteWholeLine(field: TextField) {
      if (!(field instanceof HTMLTextAreaElement)) {
        deleteRange(field, 0, field.value.length)
        return
      }
      const value = field.value
      const { start, end } = lineBounds(value, cursorOf(field))
      if (end < value.length) deleteRange(field, start, end + 1)
      else if (start > 0) deleteRange(field, start - 1, end)
      else deleteRange(field, 0, value.length)
    }

    function changeWholeLine(field: TextField, state: FieldState) {
      if (field instanceof HTMLTextAreaElement) {
        const { start, end } = lineBounds(field.value, cursorOf(field))
        deleteRange(field, start, end)
        moveCursor(field, start)
      } else {
        deleteRange(field, 0, field.value.length)
      }
      setMode(field, state, "insert")
    }

    function joinLines(field: HTMLTextAreaElement) {
      const value = field.value
      const pos = cursorOf(field)
      const { start, end } = lineBounds(value, pos)
      if (end >= value.length) return // last line: nothing to join
      const currentLine = value.slice(start, end)
      const nextStart = end + 1
      const nextEnd = (() => {
        const next = value.indexOf("\n", nextStart)
        return next === -1 ? value.length : next
      })()
      const nextLine = value.slice(nextStart, nextEnd)
      if (currentLine.length === 0) {
        // Joining onto an empty line just removes the newline.
        deleteRange(field, end, nextStart)
        moveCursor(field, end)
        return
      }
      let trailing = 0
      while (
        trailing < currentLine.length
        && /\s/.test(currentLine.charAt(currentLine.length - 1 - trailing))
      ) {
        trailing++
      }
      let leading = 0
      while (leading < nextLine.length && /\s/.test(nextLine.charAt(leading))) {
        leading++
      }
      const cutFrom = end - trailing
      const cutTo = nextStart + leading
      deleteRange(field, cutFrom, cutTo)
      insertText(field, cutFrom, " ")
      moveCursor(field, cutFrom + 1)
    }

    function openLine(
      field: HTMLTextAreaElement,
      state: FieldState,
      above: boolean,
    ) {
      const { start, end } = lineBounds(field.value, cursorOf(field))
      if (above) {
        insertText(field, start, "\n")
        moveCursor(field, start)
      } else {
        insertText(field, end, "\n")
        moveCursor(field, end + 1)
      }
      setMode(field, state, "insert")
    }

    /** Apply d/c/y to [from, to); yank parks the cursor at the range start. */
    function applyRange(
      field: TextField,
      state: FieldState,
      op: Operator,
      from: number,
      to: number,
    ): boolean {
      if (to <= from) return true
      if (op === "y") {
        yank(field.value.slice(from, to), false)
        moveCursor(field, from)
        return true
      }
      deleteRange(field, from, to)
      if (op === "c") setMode(field, state, "insert")
      return true
    }

    /** d/c/y + i/a + object: `diw`, `caw`, `di"`, `ca(`, … */
    function applyTextObject(
      field: TextField,
      state: FieldState,
      op: Operator,
      key: string,
      around: boolean,
    ): boolean {
      const value = field.value
      const pos = cursorOf(field)
      let bounds: { start: number; end: number } | null = null
      if (key === "w") {
        bounds = wordObjectBounds(value, pos, around)
      } else if (key === '"' || key === "'" || key === "`") {
        bounds = quoteObjectBounds(value, pos, key, around)
      } else {
        const pair = BRACKET_OBJECTS[key]
        if (pair) {
          bounds = bracketObjectBounds(value, pos, pair[0], pair[1], around)
        }
      }
      // No enclosing object: consumed no-op (vim would beep).
      if (!bounds) return true
      return applyRange(field, state, op, bounds.start, bounds.end)
    }

    function applyToBufferStart(
      field: TextField,
      state: FieldState,
      op: Operator,
    ) {
      return applyRange(field, state, op, 0, cursorOf(field))
    }

    function applyToBufferEnd(
      field: TextField,
      state: FieldState,
      op: Operator,
    ) {
      return applyRange(field, state, op, cursorOf(field), field.value.length)
    }

    /** One operator + motion (`dw`, `cb`, `c$`, `c^`, `dd`, …). */
    function applyOperator(
      field: TextField,
      state: FieldState,
      op: Operator,
      key: string,
    ): boolean {
      const value = field.value
      const pos = cursorOf(field)
      const { start: lineStart, end: lineEnd } = lineBounds(value, pos)

      if (key === op) {
        // Linewise doubles: dd / cc / yy.
        if (op === "y") {
          yankLineOrAll(field)
          return true
        }
        if (op === "d") {
          deleteWholeLine(field)
          return true
        }
        changeWholeLine(field, state)
        return true
      }

      let from = pos
      let to = pos
      switch (key) {
        case "w":
          // `cw` stops at the word's end (vim's cw behaves like ce).
          to =
            op === "c"
              ? Math.min(wordEnd(value, pos) + 1, value.length)
              : wordForward(value, pos)
          break
        case "e":
          to = Math.min(wordEnd(value, pos) + 1, value.length)
          break
        case "b": {
          const target = wordBackward(value, pos)
          from = target
          to = pos
          break
        }
        case "0":
          from = lineStart
          to = pos
          break
        case "^":
          from = firstNonBlank(value, lineStart)
          to = pos
          break
        case "$":
          to = lineEnd
          break
        default:
          // Unknown operator target: consumed no-op (vim would beep).
          return true
      }
      return applyRange(field, state, op, from, to)
    }

    /** A NORMAL-mode key; returns false for keys that should pass through. */
    function handleNormalKey(
      field: TextField,
      state: FieldState,
      key: string,
    ): boolean {
      const value = field.value
      const pos = cursorOf(field)
      const multiline = field instanceof HTMLTextAreaElement

      // Multi-key chains: operator + (motion | i/a object | g/G), and g
      // prefixes (gg on its own, dgg/cgg/ygg chained from an operator).
      const pending = state.pending
      if (pending) {
        switch (pending.type) {
          case "op": {
            state.pending = null
            const { op } = pending
            if (key === "i" || key === "a") {
              state.pending = { type: "object", op, around: key === "a" }
              return true
            }
            if (key === "g") {
              state.pending = { type: "g", op }
              return true
            }
            if (key === "G") {
              // Buffer motions need newlines to mean anything.
              if (!multiline) return true
              return applyToBufferEnd(field, state, op)
            }
            return applyOperator(field, state, op, key)
          }
          case "object": {
            state.pending = null
            return applyTextObject(
              field,
              state,
              pending.op,
              key,
              pending.around,
            )
          }
          case "g": {
            state.pending = null
            if (key !== "g") return true
            if (pending.op) {
              if (!multiline) return true
              return applyToBufferStart(field, state, pending.op)
            }
            if (!multiline) return true
            moveCursor(field, 0)
            return true
          }
        }
      }

      switch (key) {
        case "h":
        case "Backspace":
          moveCursor(field, Math.max(0, pos - 1))
          return true
        case "l":
        case " ":
          moveCursor(field, Math.min(value.length, pos + 1))
          return true
        case "w":
          moveCursor(field, wordForward(value, pos))
          return true
        case "b":
          moveCursor(field, wordBackward(value, pos))
          return true
        case "e":
          moveCursor(field, wordEnd(value, pos))
          return true
        case "0":
          moveCursor(field, lineBounds(value, pos).start)
          return true
        case "^": {
          const { start } = lineBounds(value, pos)
          moveCursor(field, firstNonBlank(value, start))
          return true
        }
        case "$": {
          const { start, end } = lineBounds(value, pos)
          moveCursor(field, Math.max(start, end - 1))
          return true
        }
        case "G": {
          // Buffer motions are textarea-only; single-line fields have 0/$.
          if (!multiline) return true
          const lastLineStart = field.value.lastIndexOf("\n") + 1
          moveCursor(field, firstNonBlank(value, lastLineStart))
          return true
        }
        case "g":
          state.pending = { type: "g" }
          return true
        case "j":
        case "k": {
          const delta = key === "j" ? 1 : -1
          if (multiline) moveVisualVertical(field, delta)
          return true
        }
        case "Enter":
          // NORMAL-mode Enter is vim's "go down" (first non-blank of the
          // next line), never a newline. Single-line fields keep native
          // Enter so forms and cmd bars still submit/select.
          if (multiline) {
            const { end } = lineBounds(value, pos)
            if (end < value.length) {
              moveCursor(field, firstNonBlank(value, end + 1))
            }
            return true
          }
          return false
        case "x":
          if (pos < value.length) deleteRange(field, pos, pos + 1)
          return true
        case "X":
          if (pos > 0) deleteRange(field, pos - 1, pos)
          return true
        case "D":
          deleteRange(field, pos, lineBounds(value, pos).end)
          return true
        case "C":
          deleteRange(field, pos, lineBounds(value, pos).end)
          setMode(field, state, "insert")
          return true
        case "u":
          document.execCommand("undo")
          return true
        case "p":
          pasteRegister(field, false)
          return true
        case "P":
          pasteRegister(field, true)
          return true
        case "y":
          state.pending = { type: "op", op: "y" }
          return true
        case "Y":
          yankLineOrAll(field)
          return true
        case "d":
          state.pending = { type: "op", op: "d" }
          return true
        case "c":
          state.pending = { type: "op", op: "c" }
          return true
        case "S":
          changeWholeLine(field, state)
          return true
        case "v":
          // Enter charwise VISUAL mode.
          state.visual = { anchor: pos, cursor: pos, linewise: false }
          setMode(field, state, "visual")
          applyVisualSelection(field, state)
          return true
        case "V": {
          // Enter linewise VISUAL mode: the current line pre-selected.
          const anchor = multiline ? lineBounds(value, pos).start : 0
          const cursor = multiline ? lineBounds(value, pos).end : value.length
          state.visual = { anchor, cursor, linewise: true }
          setMode(field, state, "visual")
          applyVisualSelection(field, state)
          return true
        }
        case "J":
          if (multiline) joinLines(field)
          return true
        case "i":
          setMode(field, state, "insert")
          return true
        case "a":
          moveCursor(field, Math.min(value.length, pos + 1))
          setMode(field, state, "insert")
          return true
        case "I": {
          const { start } = lineBounds(value, pos)
          moveCursor(field, firstNonBlank(value, start))
          setMode(field, state, "insert")
          return true
        }
        case "A":
          moveCursor(field, lineBounds(value, pos).end)
          setMode(field, state, "insert")
          return true
        case "o":
        case "O": {
          // Open-line needs newlines; textarea-only.
          if (!multiline) return true
          openLine(field, state, key === "O")
          return true
        }
        default:
          return false
      }
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.isComposing) return
      // Chords (Ctrl/Cmd/Alt + key) stay native: Ctrl+V, Ctrl+Z, etc.
      if (event.ctrlKey || event.metaKey || event.altKey) return
      // Modifier keydowns preceding a shifted key must not touch pending
      // state (see NON_COMMAND_KEYS).
      if (NON_COMMAND_KEYS.has(event.key)) return
      const target: EventTarget | null = event.target
      if (!isMiniVimField(target)) return

      const field = target
      const state = stateFor(field)

      if (state.mode === "insert") {
        if (event.key === "Escape") {
          setMode(field, state, "normal")
          event.preventDefault()
          event.stopPropagation()
        }
        return
      }

      if (state.mode === "visual") {
        // Esc leaves VISUAL for NORMAL; the overlay-close Esc is the later
        // one (visual -> normal -> insert/close), like every other surface.
        if (event.key === "Escape") {
          setMode(field, state, "normal")
          event.preventDefault()
          event.stopPropagation()
          showCaret(field)
          return
        }
        if (handleVisualKey(field, state, event.key)) {
          event.preventDefault()
          event.stopPropagation()
          showCaret(field)
          return
        }
        if (/^.$/u.test(event.key)) {
          // Unknown printable keys do nothing in VISUAL.
          event.preventDefault()
          event.stopPropagation()
          showCaret(field)
          return
        }
        return
      }

      // Esc in NORMAL cancels a pending operator; a bare Esc falls through
      // so overlay inputs (sheets, dialogs, cmd bars) still close on it.
      if (event.key === "Escape") {
        if (state.pending) {
          state.pending = null
          event.preventDefault()
          event.stopPropagation()
          showCaret(field)
          return
        }
        setMode(field, state, "insert")
        return
      }

      if (handleNormalKey(field, state, event.key)) {
        event.preventDefault()
        event.stopPropagation()
        showCaret(field)
        return
      }
      if (/^.$/u.test(event.key)) {
        // Unknown printable key in NORMAL: swallowed, nothing is typed.
        event.preventDefault()
        event.stopPropagation()
        showCaret(field)
        return
      }
      // Tab, Enter, arrows, and other control keys pass through untouched;
      // keyup repositions the block cursor after the native caret moves.
    }

    /** Native caret moves (arrows, clicks) also move the block cursor. */
    function onCaretActivity(event: Event) {
      if (!activeNormalField) return
      if (event.target !== activeNormalField) return
      scheduleShowCaret(activeNormalField)
    }

    function onViewportChange() {
      if (activeNormalField) scheduleShowCaret(activeNormalField)
    }

    function onFocusOut(event: FocusEvent) {
      const target: EventTarget | null = event.target
      if (!isMiniVimField(target)) return
      const state = states.get(target)
      if (state) setMode(target, state, "insert")
      states.delete(target)
    }

    document.addEventListener("keydown", onKeyDown, true)
    document.addEventListener("keyup", onCaretActivity, true)
    document.addEventListener("click", onCaretActivity, true)
    document.addEventListener("select", onCaretActivity, true)
    document.addEventListener("focusout", onFocusOut, true)
    window.addEventListener("scroll", onViewportChange, true)
    window.addEventListener("resize", onViewportChange)
    return () => {
      document.removeEventListener("keydown", onKeyDown, true)
      document.removeEventListener("keyup", onCaretActivity, true)
      document.removeEventListener("click", onCaretActivity, true)
      document.removeEventListener("select", onCaretActivity, true)
      document.removeEventListener("focusout", onFocusOut, true)
      window.removeEventListener("scroll", onViewportChange, true)
      window.removeEventListener("resize", onViewportChange)
      if (caretRaf) cancelAnimationFrame(caretRaf)
      if (blinkTimer !== undefined) clearTimeout(blinkTimer)
      caretEl?.remove()
      caretEl = null
      for (const field of normalFields) {
        field.removeAttribute("data-minivim")
      }
    }
  }, [enabled])
}
