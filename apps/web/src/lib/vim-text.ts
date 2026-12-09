/**
 * Vim word-motion primitives shared by the mini-vim input engine and the
 * canvas ex-command line. Words are letter/digit/underscore runs; other
 * non-whitespace characters form punctuation runs; whitespace separates.
 */

export type CharClass = "word" | "space" | "punct"

export function classOf(value: string, index: number): CharClass | "end" {
  const ch = value.charAt(index)
  if (ch === "") return "end"
  if (ch === " " || ch === "\n" || ch === "\t") return "space"
  return /[\p{L}\p{N}_]/u.test(ch) ? "word" : "punct"
}

export function wordForward(value: string, pos: number): number {
  const n = value.length
  let i = pos
  const cls = classOf(value, i)
  if (cls === "word" || cls === "punct") {
    while (i < n && classOf(value, i) === cls) i++
  }
  while (i < n && classOf(value, i) === "space") i++
  return i
}

export function wordBackward(value: string, pos: number): number {
  let i = Math.min(pos, value.length)
  while (i > 0 && classOf(value, i - 1) === "space") i--
  if (i > 0) {
    const cls = classOf(value, i - 1)
    while (i > 0 && classOf(value, i - 1) === cls) i--
  }
  return i
}

/** End of the current/next word, cursor ON its last character (vim `e`). */
export function wordEnd(value: string, pos: number): number {
  const n = value.length
  if (n === 0) return 0
  let i = pos
  const atEndOfRun = (idx: number) => {
    const cls = classOf(value, idx)
    if (cls === "end" || cls === "space") return false
    return classOf(value, idx + 1) !== cls
  }
  // Vim `e` from the last character of a word jumps to the next word's end.
  if (atEndOfRun(i)) {
    i++
    while (i < n && classOf(value, i) === "space") i++
    if (i >= n) return n - 1
    const cls = classOf(value, i)
    let j = i
    while (j + 1 < n && classOf(value, j + 1) === cls) j++
    return j
  }
  if (classOf(value, i) === "space") {
    while (i < n && classOf(value, i) === "space") i++
  }
  if (i >= n) return n - 1
  const cls = classOf(value, i)
  i++
  while (i < n && classOf(value, i) === cls) i++
  return i - 1
}

export function firstNonBlank(value: string, pos: number): number {
  let i = pos
  while (
    i < value.length
    && (value.charAt(i) === " " || value.charAt(i) === "\t")
  )
    i++
  return i
}

// --- text objects (pure bounds; callers apply d/c/y to the range) -----------

export const BRACKET_OBJECTS: Record<string, [string, string]> = {
  "(": ["(", ")"],
  ")": ["(", ")"],
  "[": ["[", "]"],
  "]": ["[", "]"],
  "{": ["{", "}"],
  "}": ["{", "}"],
  "<": ["<", ">"],
  ">": ["<", ">"],
}

/** Bounds of the word run under the cursor (i = inner, a = around). */
export function wordObjectBounds(
  value: string,
  rawPos: number,
  around: boolean,
): { start: number; end: number } | null {
  const n = value.length
  if (n === 0) return null
  const pos = Math.min(rawPos, n - 1)
  const cls = classOf(value, pos)
  if (cls === "word" || cls === "punct") {
    let start = pos
    let end = pos + 1
    while (start > 0 && classOf(value, start - 1) === cls) start--
    while (end < n && classOf(value, end) === cls) end++
    if (around) {
      // Prefer the trailing whitespace, else the leading one.
      let after = end
      while (after < n && classOf(value, after) === "space") after++
      if (after > end) return { start, end: after }
      let before = start
      while (before > 0 && classOf(value, before - 1) === "space") before--
      return { start: before, end }
    }
    return { start, end }
  }
  // Whitespace run under the cursor; `aw` also takes the word after it.
  let start = pos
  let end = pos + 1
  while (start > 0 && classOf(value, start - 1) === "space") start--
  while (end < n && classOf(value, end) === "space") end++
  if (around) {
    while (end < n && classOf(value, end) !== "space") end++
  }
  return { start, end }
}

/** Inside/around the quote pair enclosing the cursor (parity-matched). */
export function quoteObjectBounds(
  value: string,
  pos: number,
  quote: string,
  around: boolean,
): { start: number; end: number } | null {
  let open = -1
  let close = -1
  if (value.charAt(pos) === quote) {
    const before = value.slice(0, pos).split(quote).length - 1
    if (before % 2 === 0) {
      open = pos
      close = value.indexOf(quote, pos + 1)
    } else {
      open = value.lastIndexOf(quote, pos - 1)
      close = pos
    }
  } else {
    open = value.lastIndexOf(quote, pos - 1)
    close = value.indexOf(quote, pos + 1)
  }
  if (open === -1 || close === -1 || close <= open) return null
  return around
    ? { start: open, end: close + 1 }
    : { start: open + 1, end: close }
}

/** Inside/around a bracket pair (nesting-aware, cursor may sit on either). */
export function bracketObjectBounds(
  value: string,
  pos: number,
  openCh: string,
  closeCh: string,
  around: boolean,
): { start: number; end: number } | null {
  const n = value.length
  let open = -1
  if (value.charAt(pos) === openCh) {
    open = pos
  } else {
    const backFrom = value.charAt(pos) === closeCh ? pos - 1 : pos
    let depth = 0
    for (let i = backFrom; i >= 0; i--) {
      const ch = value.charAt(i)
      if (ch === closeCh) depth++
      else if (ch === openCh) {
        if (depth === 0) {
          open = i
          break
        }
        depth--
      }
    }
  }
  if (open === -1) return null
  let close = -1
  let depth = 0
  for (let i = open + 1; i < n; i++) {
    const ch = value.charAt(i)
    if (ch === openCh) depth++
    else if (ch === closeCh) {
      if (depth === 0) {
        close = i
        break
      }
      depth--
    }
  }
  if (close === -1) return null
  return around
    ? { start: open, end: close + 1 }
    : { start: open + 1, end: close }
}

// --- shared yank register ----------------------------------------------------
// One register across all mini-vim surfaces: yank in an input field, paste
// in the ex-command line and vice versa.

interface YankRegister {
  text: string
  linewise: boolean
}

let register: YankRegister | null = null

export function vimYankRegister(text: string, linewise: boolean) {
  register = { text, linewise }
}

export function vimGetRegister(): YankRegister | null {
  return register
}
