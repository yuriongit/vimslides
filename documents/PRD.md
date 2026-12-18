# PRD

Nov 15, 2026 · @Yuri O

## Overview

VimSlides is a web presentation editor where you build free-form slides with a Vim-based experience.

It solves one problem: editing slides in Google Slides or PowerPoint is slow and mouse dependent, and anyone who works in Vim loses the speed they have in their editor. VimSlides keeps the free-form slide model those tools use (boxes placed on a canvas) and replaces the interaction with modal editing, motions and ex commands. It is not a markdown-to-slides tool.

The product is keyboard first. The mouse works and stays available, but nothing about the core workflow depends on it.

**Stack:** TypeScript, React with Vite, Tailwind v4, shadcn, TanStack Router, Supabase (auth and cloud storage). Current state: a working skeleton with Supabase auth, a public layout, a protected layout and a `/presentations` route.

## Users and differentiator

The audience is one group: people who already know Vim. Most of them are developers, so the first user is a developer presenting to their team, but it also covers designers and students who know Vim and have to make presentations. People learning Vim on their own may benefit too, but they are not the target.

The nearest alternatives (Marp, Slidev, reveal.js) have you edit markdown that becomes slides. VimSlides is different in one way: slides are free-form, like Google Slides, and Vim bindings drive the layout and the text. That free-form canvas is also what makes the keyboard design hard, because Vim has no native concept of position, size or stacking order. The movement and scope design in this document exists to answer that.

## Core model: modes, scopes, commands

The editor has four modes and two scopes, and a separate command line for ex commands.

| Mode         | What it does                                                                          |
| ------------ | ------------------------------------------------------------------------------------- |
| Normal       | Navigate and act on the current target. A border around a box shows it is the target. |
| Insert       | Type text into a box.                                                                 |
| Visual       | Select text. Selecting several boxes comes in a later version.                        |
| Command-line | Entered with `:`. Runs ex commands.                                                   |

**Scopes.** A scope decides what the motion keys move through. v1 has two:

- **Base scope:** the slide canvas. Motions move between boxes and act on them as objects.
- **Text scope:** the text inside one box. Motions behave like Vim text motions.

Zooming in from a box enters its text. Zooming out returns to the boxes. The slide itself is not a scope. Groups, a later feature, will add a scope that holds flat elements.

**Scope keys.**

- `gj` zooms into a scope.
- `gk` zooms out of a scope.
- `gg` zooms to the base (top) scope.
- `G` zooms to the deepest (bottom) scope.

**Commands.** Normal-mode keys handle navigation, movement and editing. Ex commands (typed after `:`) handle file and app level actions: save, quit, present. Slides also get Vim-style commands.

## v1 scope

v1 lets a logged-in user build a multi-slide deck of text boxes using only the keyboard, save it, and present it.

**In v1**

- Auth and `/presentations`: create, open, rename and delete a presentation. A project is one presentation.
- 16:9 slides: add, delete, reorder, navigate.
- Text boxes: create, delete, edit text, move, change stacking order. Boxes auto-fit to their text.
- Text styling: font size and color.
- The four modes and two scopes from the core model.
- Ex commands: `:w`, `:wq`, `:q`, `:q!`, `:present` and `:export`.
- Undo and redo, persisted locally.
- Full-screen present mode.
- PDF export with `:export`. It comes last in the build order and is the first item to cut.

**Out of v1**

- Images, shapes and code blocks. Text boxes only.
- Collaboration, themes, transitions, presenter notes and share links.
- Import from PowerPoint or Google Slides.
- Grid snapping, box width rules and resizing.
- Selecting several boxes in visual mode.
- Groups.

## Editor behavior

Every interaction in v1 is a key sequence, so this section defines the sequences that are decided and marks the ones that are not.

**Moving a box.** There are two step sizes, borrowed from Vim's own jump motions. The curly braces `{` `}` move a box a large step and the parentheses `(` `)` move it a small step, because in Vim the curly braces travel further than the parentheses. The first key sets the axis and direction: `j` moves the box down and `k` moves it up. The next key sets the step size, for example `j` then `{` for a large step down. There is no grid snapping in v1, and counts (moving a box by a given number of steps) come later. Horizontal movement is not yet defined, see open questions.

> As built (Dec 2026): the two-step scheme was replaced. `h j k l` nudge the selected box directly, with a count scaling the step, and `f`/`g` right after a move boost the step to 48px and 128px. Alignment keys place a box against the slide margins (vertical top/center/bottom, horizontal left/center/right).

**Moving between slides.** From the base scope, reached with `gg` from any deeper scope, uppercase `S` (key not final) moves between slides by a count, for example four slides down. The slide itself is not a scope.

> As built (Dec 2026): slides navigate with `sj`/`sk` by count and `sg`/`sG` to first/last, reorder with `(` `)`, and move through the slide register: `ds` cuts the current slide (lowercase, matching box `dd`), `yS` yanks it, `ps`/`pS` paste after/before. Marks (`m{a-z0-9}`, `'`) bookmark and jump between slides.

**Text boxes.**

- A box auto-fits its size to its text. Width rules and resizing arrive in a later minor version.
- Each slide keeps a back-to-front order of its boxes, as Google Slides does. Commands move a box above or below others. Keys are not yet decided.

  > As built (Dec 2026): `]` `[` move one layer forward/back, `}` `{` send to front/back.
- Visual mode selects text. Selecting several boxes comes later.

**Mouse.** The mouse stays supported for everything. The goal is that the keyboard is faster, not that the mouse is removed.

## Persistence and accounts

The cloud copy changes only when the user writes it with `:w`, and the app keeps a local working copy in between, the way Vim keeps swap files.

- **Accounts are required.** The product does not work without logging in. Accounts exist for cloud storage and access from anywhere.
- **No autosave to the cloud.** Supabase receives a presentation only when the user runs `:w`. `:wq` writes and then returns to `/presentations`.
- **Local working copy.** The web app keeps drafts on the device between writes. Undo and redo history is persisted locally too. Whether it gets its own undo file, as Vim does, is not decided.
- **Draft conflicts.** If the local draft and the cloud copy differ, for example after editing on two devices, the cloud copy wins.
- **`:q`** returns to the `/presentations` route. With unsaved changes it refuses until the user runs `:q!`, as in Vim.
- **Desktop later.** The planned end state is a desktop application that creates local-first files and writes them to the cloud with `:w`. The web version comes first because developing inside a desktop framework this early would slow the work down.
- **Browser keys.** Ctrl-R is the only browser-reserved key the design expects to use. It is likely to be interceptable by the page, unlike Ctrl-W, Ctrl-T and Ctrl-N, but this needs testing in the target browsers.

## Presenting and export

Presenting is an ex command, and PDF is the first export format.

- **Present.** `:present` opens the deck in full-screen. While presenting, `j` and `k` move between slides, `gg` jumps to the first slide and `G` to the last. Escape exits the presentation mode..
- **PDF export.** The first export format, added to get exporting running. It uses `:export`.
- **Layout model.** The slide layout is meant to stay as close to Google Slides as possible: free-form boxes with a back-to-front order. That is what lets later import and export (PowerPoint and Google Slides) map onto the data model without a redesign. PowerPoint comes after Google Slides.

## Settings (added Dec 2026)

A settings page at `/settings`, also opened with the `:settings` ex command, holds personal preferences saved per account in Postgres. The API serves defaults until the user saves a row, so a fresh account behaves exactly like a saved one.

Editing is draft-then-save: theme and accent preview live while the draft changes, but only Save writes to the cloud, Cancel discards, and leaving with unsaved changes asks first, through the same dialog the editor uses. The settings cover existing features only:

- **Theme** — light, dark or system.
- **Accent color** — six Catppuccin-paired swatches; purple is the default and changes nothing.
- **Confirm before cloud writes** — the confirmation prompt on `:w`, `:wq` and `:x`.
- **Show key hints** — the which-key hint bar shown while composing key sequences.
- **Use Mini-Vim in all input-areas** — off by default; see the next section.
- **Open sidebar by default** — whether the dashboard sidebar starts expanded; on by default.
- **Default list order and view** — how `/presentations` sorts and lays out on load.

`:settings` opens the page from the editor's ex command line and from the dashboard's `:` command bar.

## Mini-Vim in input areas (added Dec 2026)

Mini-Vim is an opt-in setting that puts a basic set of Vim keys into every input area: text fields, textareas and form fields across the app. The in-box text editor already runs the full engine and is not affected.

Fields start in insert mode, exactly as they behave without the setting. Esc switches to normal mode with a block cursor, where unknown printable keys do nothing and `i` `a` `I` `A` return to insert. A second Esc closes the surrounding overlay, so dialogs, sheets and the command line still dismiss normally. Operators `d` `c` `y` take motions (`w b e 0 ^ $`) and text objects (`iw aw`, quote and bracket pairs), doubled keys go linewise (`dd cc yy`), and `p` `P` paste from a register shared across every surface. Edits run through the browser's own editing commands, so controlled inputs stay in sync and every edit lands on the native undo stack.

Textareas get the newline commands (`j`/`k` visual-line movement, `J`, `o`/`O`, `gg`/`G`); single-line fields keep their one-line equivalents and their native Enter for submitting forms. Visual mode works with `v` and `V`, and `o` swaps the selection ends.

The canvas command line supports the same normal and visual keys as part of the editor's modal model, rather than behind the toggle. This is temporary: the command line will move behind the Use Mini-Vim toggle in a later change. Remove this note once that happens.

## Shipped beyond v1 (updated Dec 2026)

The in-app `/docs` pages are the complete, authoritative reference for every key and command below.

- **Ex commands.** The original save/quit set grew to full coverage: styling (`:bold :italic :align :size :color :bullets :bg :front :back :img <url>`), slide management (`:s new|newabove|del|dup|up|down`, `:m <N>`, `:<N>`, `:first/:last/:$`, `:next/:prev`), search and substitution (`/` `?` `n` `N`, `:noh`, `:s` and `:%s` regex replaces), persistence (`:w :wq :x :q :q! :undo :redo`), and export/import (`:export raw|pdf` — alias `:exp` — and `:import <source>` — alias `:imp` — from a local file; Google Slides and PowerPoint import are still later items).
- **Boxes.** Text and image boxes. `:img <url>` adds an image. Boxes are deleted, cleared, yanked and pasted (`dd cc yy P`) and their z-order is decided: `]` `[` move one layer, `}` `{` send to front/back.
- **Counts and step boosts.** Most bindings take a count. The planned two-step move scheme (`j{`) was replaced by direct `h j k l` nudges with counts, and a following `f`/`g` boosts the step to 48px/128px.
- **TEXT scope.** The full Vim engine inside a box: motions (`w b e 0 ^ $ gg G { } % f t`), operators with counts (`d c y gu gU g~`), text objects (word/WORD/paragraph, quote and bracket pairs), visual mode (`v V o`), indent and join, replace and substitute edits, and a shared 50-step undo stack.
- **Presenting and export.** `:present` fullscreen with `j k gg G` navigation; `:export raw` downloads the deck JSON; `:export pdf` prints one slide per page. Present, print and the dashboard preview share the editor's static box renderer, so what is on the slide dictates what they all show.
- **Route command bar.** Every signed-in page outside the dashboard and the editor gets a small `:` bar for moving between the parts of the app: `:home` to the dashboard, `:settings`, and `:docs` (the public docs surface it only while signed in). Route commands are a special class, rendered in the accent color, and the dashboard's command bar integrates them instead of stacking a second bar.
- **Presentation previews.** The dashboard grid shows a 1280x720 WebP thumbnail of each presentation's first slide, generated in the browser when the user saves (`:w`, `:wq`, `:x`, `ZZ` — never on typing or edits) and stored in S3 under `previews/{userId}/{presentationId}/{hash}.webp`. The list endpoint returns presigned URLs only, never slide JSON. Generation is gated by a hash of everything that affects the first slide's look (content, applied theme, font, aspect, renderer version), so unchanged slides skip the draw and failed generations retry on the next save without ever failing the save. Images paint in box order: a CORS-readable image draws its pixels at the rect the DOM shows; one the canvas cannot read draws a neutral placeholder at that same rect; a dead URL draws nothing, like present mode. When generation finishes, the dashboard card swaps its thumbnail in live — no reload, no sync press. Presentations saved before this feature show "No preview" until their next save.
- **Dashboard.** `/presentations` has grid/list layouts, ordering by last-modified or created date, a `:` command bar covering create/open/rename/delete/import/sync/order plus the route commands, and grid cards that render the S3 preview thumbnail.

## After v1

Only one later item has a version attached: box width rules arrive in a later minor version. The rest have no order or version yet.

- Box width rules and resizing, in a later minor version.
- Visual mode across several boxes.
- Groups of flat elements, with a scope to move through their members.
- Import from Google Slides, then PowerPoint, built together with further export formats.
- A desktop application with local-first files.
- Images, shapes and code blocks.
- Collaboration, themes, transitions, presenter notes and share links, with no timing set.

## Open questions

These need a decision before v1 is a buildable spec.

- [x] **Slide operations.** Which of delete, copy, paste and reorder are normal-mode keys and which are ex commands?
  - [x] Answer: both, settled as built. Slides navigate and reorder with normal-mode keys (`sj sk`, `( )`), cut/yank/paste through the slide register (`ds yS ps pS`), and ex commands `:s` and `:m` handle new/delete/duplicate/move. Delete-slide is `ds`, matching box `dd`.
- [x] **Horizontal movement.** Do `h` and `l` mirror `j` and `k` when moving a box, and once the direction is set, does `}` differ from `{`?
  - [x] Answer: `h`/`l` mirror `j`/`k` with counts; the `{`/`(` two-step scheme was dropped in favor of a following `f`/`g` step boost.
- [x] **Key collisions in the text scope.** In Vim, `gg`, `G`, `gj` and `gk` move to the first line, the last line and by display line. Do the scope keys override these inside a box, or work only in the base scope?
  - [x] Answer: the scope keys are `gj` (enter) and `gk` (exit) only; inside a box, `gg` and `G` keep their Vim meaning (top/bottom of the box).
- [x] **Undo and drafts in v1.** Undo storage was marked not part of v1. Does that mean undo history is not persisted in v1, and are local drafts still in?
  - [x] Answer: Undo history is not apart of v1, and yes local drafts are still in.
