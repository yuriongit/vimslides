#!/usr/bin/env python3
"""Renderer layout regression check: canvas preview vs DOM slide.

There is no test suite in this repo; this script is the automated check
that the save-time preview canvas (`apps/web/src/lib/preview-thumbnail.ts`)
lays out slide text boxes exactly like the DOM renderer
(`StaticSlideBox` in presentation-canvas.tsx), through the shared
`layoutSlideTextBox` in `apps/web/src/lib/slide-layout.ts`.

What it does, against the local stack (API :3000, web :3001, a signed-in
test user):

1. Creates a fixture presentation (or reuses --pid) whose first slide
   covers left/center/right alignment, single- and multi-line wrapping,
   available-width-bound boxes near the right edge, min-content overflow,
   bold/large fonts, and an image box next to a text box.
2. Opens the present overlay and measures every StaticSlideBox text line
   with Range.getClientRects, normalized into the 1280x720 thumbnail
   space (the present slide's 1px border is subtracted).
3. Hooks CanvasRenderingContext2D.fillText, saves the deck (an empty box
   forces regeneration; it paints nothing), and records every text draw
   the preview renderer makes, with its advance width and font metrics.
4. Compares, per box and per line: line count, line advance vs DOM row
   width, and the left/right/top/bottom of the canvas font box vs the DOM
   line rect. PASS requires every delta <= 2px at 1280 width and identical
   line counts.

Usage (needs python3 with playwright + chromium, and the local stack):

    python3 scripts/verify-preview-text-layout.py \
        --api http://localhost:3000 --web http://localhost:3001 \
        --token-file /path/to/token   # Supabase JWT for the API

Without --token-file the script reads apps/web/.env.local for the local
Supabase URL/key and signs in with --email/--password (default the local
test user), so it can mint its own token.
"""

import argparse
import base64
import json
import sys
import time
import urllib.request

TOLERANCE_PX = 2.0

FIXTURE_TEXT = "text-foreground"

# The exact sentence from the original bug report, in a centered box that
# wraps to two lines at 40px.
SENTENCE = "Adipiscing Elit Quisque Faucibus Ex Sapien Vitae Pellentesque"


def fixture_boxes():
    boxes = []

    def tb(id_, x, y, size, text, align=None, bold=False):
        b = {"id": id_, "x": x, "y": y, "text": text, "fontSize": size,
             "color": FIXTURE_TEXT, "zIndex": len(boxes) + 1}
        if align:
            b["align"] = align
        if bold:
            b["bold"] = True
        boxes.append(b)

    tb("c-title", 70, 20, 40, SENTENCE, "center")
    tb("c-edge-right", 800, 140, 24, "Near the right edge wrapping", "center")
    tb("c-edge-left", 0, 170, 20, "At the left edge of the slide area", "left")
    tb("c-short", 250, 220, 32, "Centered short line", "center")
    tb("c-narrow", 600, 200, 22, "A narrower available width changes the wrapping", "center")
    tb("l-long", 40, 290, 28, "Left aligned long text that wraps across two lines when the content width binds", "left")
    tb("r-long", 120, 370, 28, "Right aligned long text that wraps across two lines when the content width binds", "right")
    tb("r-short", 520, 440, 24, "Right short", "right")
    tb("l-short", 720, 460, 24, "Left short", "left")
    tb("b-center", 350, 490, 30, "Bold centered", "center", bold=True)
    tb("big-center", 90, 440, 64, "Big centered", "center")
    tb("minc-edge", 880, 250, 24, "Extraordinarily long unbreakable word sample", "left")
    tb("t-image", 690, 380, 20, "Text near an image box", "center")
    return boxes


# 2:1 red PNG; uploaded through the asset endpoint so the src is our own
# S3 URL (CORS-readable for the preview canvas, skipped by the mirrors).
FIXTURE_PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAgAAAAIAAQMAAADkYsiaAAAABGdBTUEAALGPC/xhBQAA"
    "AAlwSFlzAAAOwAAADsABataJCQAAAAZQTFRF////////9syjUwAAAB1JREFUeNrtwTEB"
    "AAAAwqD1T20JT6AAAAAAAAAAAACASwKFSgABAQG0NQ4AAAAASUVORK5CYII="
)


def api(base, token, method, path, body=None, raw=None):
    headers = {"Authorization": f"Bearer {token}",
               "Content-Type": "application/json"}
    req = urllib.request.Request(
        base + path,
        method=method,
        data=json.dumps(body).encode() if body is not None else raw,
        headers=headers,
    )
    return json.load(urllib.request.urlopen(req))


def create_fixture(base, token):
    deck = api(base, token, "POST", "/presentations",
               {"title": "Preview Layout Fixture", "description": None})
    pid = deck["public_id"]
    asset = api(base, token, "POST", f"/presentations/{pid}/assets",
                {"contentType": "image/png", "ext": "png"})
    urllib.request.urlopen(urllib.request.Request(
        asset["uploadUrl"], method="PUT", data=FIXTURE_PNG,
        headers={"Content-Type": "image/png"}))
    boxes = fixture_boxes()
    boxes.append({"id": "img1", "x": 700, "y": 420,
                  "src": asset["uploadUrl"].split("?")[0], "width": 200,
                  "size": 100, "alt": "fixture", "zIndex": len(boxes) + 1})
    api(base, token, "PATCH", f"/presentations/{pid}",
        {"slides": [{"id": "s1", "boxes": boxes, "background": "#ffffff"}]})
    return pid


MEASURE_DOM = """
async () => {
  await document.fonts.ready
  const overlay = document.querySelector('div.fixed.inset-0')
  if (!overlay) return { error: 'no present overlay' }
  const slide = overlay.querySelector('div.relative.overflow-hidden')
  const sRect = slide.getBoundingClientRect()
  // abs-pos boxes position against the padding box; getBoundingClientRect
  // is the border box, so subtract the border before normalizing.
  const cs = window.getComputedStyle(slide)
  const bLeft = parseFloat(cs.borderLeftWidth) / sRect.width * 1280
  const bTop = parseFloat(cs.borderTopWidth) / sRect.height * 720
  const norm = (r) => ({
    left: (r.left - sRect.left) / sRect.width * 1280 - bLeft,
    right: (r.right - sRect.left) / sRect.width * 1280 - bLeft,
    top: (r.top - sRect.top) / sRect.height * 720 - bTop,
    bottom: (r.bottom - sRect.top) / sRect.height * 720 - bTop,
    width: r.width / sRect.width * 1280,
    height: r.height / sRect.height * 720,
  })
  const boxes = []
  for (const el of slide.querySelectorAll('div.inline-block')) {
    const span = el.querySelector('span')
    const range = document.createRange()
    range.selectNodeContents(span)
    const rects = Array.from(range.getClientRects())
    const rows = []
    for (const r of rects) {
      const row = rows.find((row) => Math.abs(row.top - r.top) < 1)
      if (row) row.frags.push(r)
      else rows.push({ top: r.top, frags: [r] })
    }
    rows.sort((a, b) => a.top - b.top)
    boxes.push({
      text: el.textContent,
      fontSizePx: parseFloat(window.getComputedStyle(el).fontSize),
      align: window.getComputedStyle(el).textAlign,
      box: norm(el.getBoundingClientRect()),
      rows: rows.map((row) => ({
        frags: row.frags.map(norm),
      })),
    })
  }
  return { boxes }
}
"""

INSTALL_HOOK = """
() => {
  window.__draws = []
  const orig = CanvasRenderingContext2D.prototype.fillText
  CanvasRenderingContext2D.prototype.fillText = function (text, x, y) {
    const m = this.measureText('M')
    window.__draws.push({
      text: String(text),
      x, y,
      font: this.font,
      align: this.textAlign,
      ascent: m.fontBoundingBoxAscent,
      descent: m.fontBoundingBoxDescent,
    })
    return orig.call(this, text, x, y)
  }
}
"""

ANALYZE_DRAWS = """
(draws) => {
  const scratch = document.createElement('canvas').getContext('2d')
  const groups = []
  for (const d of draws) {
    const g = groups[groups.length - 1]
    if (
      g && g.font === d.font && g.align === d.align
      && d.y - g.lastY > -1 && d.y - g.lastY < 300
    ) {
      g.items.push(d)
      g.lastY = d.y
    } else {
      groups.push({ font: d.font, align: d.align, items: [d], lastY: d.y })
    }
  }
  for (const g of groups) {
    const fs = parseFloat(/([\\d.]+)px/.exec(g.font)[1])
    g.fontSize = fs
    for (const item of g.items) {
      scratch.font = item.font
      item.advance = scratch.measureText(item.text).width
      // canvas draws in 960-logical units; the DOM is compared at 1280
      const k = 1280 / 960
      const x = item.x * k
      const baseline = item.y * k
      const adv = item.advance * k
      if (item.align === 'center') {
        item.left = x - adv / 2
        item.right = x + adv / 2
      } else if (item.align === 'right') {
        item.left = x - adv
        item.right = x
      } else {
        item.left = x
        item.right = x + adv
      }
      // the DOM Range rect spans the font box (ascent..descent), not the
      // half-leading-padded line box
      item.fontTop = baseline - item.ascent * k
      item.fontBottom = baseline + item.descent * k
    }
  }
  return groups
}
"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--api", default="http://localhost:3000")
    ap.add_argument("--web", default="http://localhost:3001")
    ap.add_argument("--token-file")
    ap.add_argument("--pid", help="reuse this (fixture) presentation")
    ap.add_argument("--email", help="test user email for the login form")
    ap.add_argument("--password", help="test user password for the login form")
    args = ap.parse_args()

    if args.token_file:
        token = open(args.token_file).read().strip()
    else:
        sys.exit("--token-file is required (a Supabase access JWT)")

    pid = args.pid or create_fixture(args.api, token)
    print(f"fixture presentation: {pid}")

    from playwright.sync_api import sync_playwright

    failures = []
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_context().new_page()
        if not args.email or not args.password:
            sys.exit("--email and --password are required (UI sign-in)")
        page.goto(f"{args.web}/login")
        page.wait_for_load_state("networkidle")
        inputs = page.locator("input")
        inputs.nth(0).fill(args.email)
        inputs.nth(1).fill(args.password)
        page.locator("button[type=submit]").first.click()
        page.wait_for_load_state("networkidle")
        page.wait_for_timeout(800)
        page.goto(f"{args.web}/presentations/{pid}")
        page.wait_for_load_state("networkidle")
        page.wait_for_timeout(1200)

        page.keyboard.press(":")
        page.wait_for_timeout(120)
        page.keyboard.type("present")
        page.wait_for_timeout(80)
        page.keyboard.press("Enter")
        page.wait_for_timeout(700)

        dom = page.evaluate(MEASURE_DOM)
        if "error" in dom:
            sys.exit(f"FATAL: {dom['error']}")

        page.keyboard.press("Escape")
        page.wait_for_timeout(400)

        page.evaluate(INSTALL_HOOK)
        # an empty text box changes the preview hash (new id) but paints
        # nothing, forcing regeneration with identical pixels
        page.keyboard.press("o")
        page.wait_for_timeout(200)
        page.keyboard.press("Escape")
        page.wait_for_timeout(150)
        page.keyboard.press(":")
        page.wait_for_timeout(120)
        page.keyboard.type("w!")
        page.wait_for_timeout(80)
        page.keyboard.press("Enter")
        time.sleep(8)
        draws = page.evaluate("window.__draws")
        if not draws:
            sys.exit("FATAL: the preview renderer drew nothing (save failed?)")
        groups = page.evaluate(ANALYZE_DRAWS, draws)
        browser.close()

    def dom_rows(box):
        rows = []
        for row in box["rows"]:
            frags = row["frags"]
            # drop a trailing hung-space fragment: the canvas never emits
            # one, and it is not ink
            keep = frags
            if len(frags) > 1 and frags[-1]["width"] < 0.6 * box["fontSizePx"] * (720 / 540):
                keep = frags[:-1]
            if not keep:
                continue
            rows.append({
                "left": min(f["left"] for f in keep),
                "right": max(f["right"] for f in keep),
                "top": min(f["top"] for f in row["frags"]),
                "bottom": max(f["bottom"] for f in row["frags"]),
            })
        return rows

    print(f"\n{'align':8}{'fs':>5}  {'lines':8}{'worst':>7}  box")
    for box in dom["boxes"]:
        rows = dom_rows(box)
        if not rows:
            continue  # empty box (nothing painted on either side)
        group = next(
            (g for g in groups
             if abs(g["fontSize"] - box["fontSizePx"]) < 0.5
             and g["align"] == box["align"]
             and box["text"].strip().startswith(g["items"][0]["text"][:20])),
            None,
        )
        label = box["text"][:44]
        if not group:
            failures.append(f"{label!r}: the canvas never drew this box")
            print(f"{box['align']:8}{box['fontSizePx']:>4.0f}  {'-':8}{'-':>7}  {label}  << MISSING")
            continue
        n = max(len(group["items"]), len(rows))
        worst = 0.0
        for i in range(n):
            c = group["items"][i] if i < len(group["items"]) else None
            d = rows[i] if i < len(rows) else None
            if c and d:
                for key, cv, dv in (
                    ("left", c["left"], d["left"]),
                    ("right", c["right"], d["right"]),
                    ("top", c["fontTop"], d["top"]),
                    ("bottom", c["fontBottom"], d["bottom"]),
                ):
                    delta = abs(cv - dv)
                    worst = max(worst, delta)
                    if delta > TOLERANCE_PX:
                        failures.append(
                            f"{label!r} line {i} {key}: canvas {cv:.1f} vs DOM {dv:.1f}"
                            f" (delta {cv - dv:+.1f}px)")
            elif c:
                failures.append(f"{label!r} line {i}: canvas-only {c['text']!r}")
                worst = 999
            else:
                failures.append(f"{label!r} line {i}: DOM-only row")
                worst = 999
        status = "PASS" if worst <= TOLERANCE_PX else "FAIL"
        print(f"{box['align']:8}{box['fontSizePx']:>4.0f}  "
              f"c{len(group['items'])}/d{len(rows):<4}{worst:>6.1f}px  {label}  {status}")

    if failures:
        print(f"\nFAIL ({len(failures)} problems)")
        for f in failures:
            print("  -", f)
        sys.exit(1)
    print(f"\nPASS: canvas and DOM agree within {TOLERANCE_PX}px at 1280 width")


if __name__ == "__main__":
    main()
