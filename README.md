# Weft

*A calm, thread-based terminal for AI-era workflows.* Electron + TypeScript + React + xterm.js.

Weft organizes the terminal around **threads of work**: a named, color-dyed group holding one
Claude Code session and the satellite terminals that belong to the same task — instead of a flat
row of anonymous tabs. See `DESIGN.md` for the full product & design plan.

## Run it

```bash
npm install          # once
npm run rebuild      # once — builds node-pty against Electron's ABI
npm run dev          # launch
```

`npm run typecheck` checks both processes; `npm run build` typechecks + bundles.

## The big ideas

- **The weave**: every command becomes a block. Shell hooks (OSC 133, injected automatically
  for zsh/bash/fish) mark command boundaries; Weft renders each exchange as a designed,
  interactive block — tinted command header, exit/duration meta, output that reflows and
  selects like a document, hover actions (copy · re-run · send to Claude · fold). Running
  commands stream live — spinners and repainting UIs (Claude Code included) render in place —
  and full-screen apps rise on a framed "stage", returning you to the composer on exit.
  ⌘J drops to the classic raw terminal any time.
- **Threads** (⌘N) group tabs around a task. Each thread gets a chalk hue that dyes the whole
  interface — the selvage rail, prompt glyph, focus rings — so you always know which task
  you're holding.
- **The composer** is the loose end of the thread — the next block, not a docked input bar.
  A real text editor: click anywhere, select, edit, ⇧⏎ for multi-line. History on ↑/⌃R,
  fish-style ghost suggestions (→ accepts), Tab completes paths against the tab's live cwd.
  Just type — printable keys find it from anywhere. Password prompts auto-mask.
- **Claude tabs** (⇧⌘T) launch your `claude` command with a ✳ badge and busy/waiting status.
  Pin one to a **split** (⌘\) and watch it work while you drive the other tabs.
- **Send to Claude** (⇧⌘A): select any output — an error, a diff — and it lands in the thread's
  Claude tab as a paste.
- When a Claude tab goes quiet after working and you're elsewhere, Weft can send a macOS
  notification; clicking it jumps straight to that tab.

## Keyboard

| | |
|---|---|
| ⌘P | command palette |
| ⌘N / ⌘T / ⇧⌘T | new thread / tab / Claude tab |
| ⌘W | close tab |
| ⌘1–9 · ⇧⌘[ ] | switch tabs |
| ⌥⌘↑ ↓ | switch threads |
| ⌘\ | toggle split (pinned tab right) |
| ⇧⌘A | send selection (or draft) to Claude |
| ⌘F / ⌘K | find in blocks / clear session |
| ⌘J / ⌘I | classic terminal / focus composer |
| ⌃R | fuzzy history (in composer) |
| ⌘↑ ⌘↓ | walk the blocks |
| ⌘B | sidebar |
| ⌘± 0 | terminal text size |

Double-click any thread or tab name to rename it in place. Right-click everything —
terminals, tabs, threads all have real menus (thread menu includes the hue picker).

## Layout

```
src/main        Electron main: node-pty + flow control, JSON persistence,
                cwd via lsof, native menu, notifications, screenshot harness
src/preload     sandboxed typed bridge (window.weft)
src/renderer    React app: zustand store · terminal registry (xterm outside
                React) · components · design tokens
src/shared      contracts shared by all three
```

Session state persists to Electron `userData` (threads, layout, per-thread history).
Claude tabs restore as shells with `claude -c` pre-filled — resuming is a choice, not a surprise.

### Dev harness

`WEFT_DEMO=1` seeds art-directed fixture threads (never touches real state).
`WEFT_SHOT=/path.png` captures a screenshot and exits; `WEFT_SHOT_STATE=palette|settings|light|welcome`
poses the UI first. `npx vite --config vite.browser.config.ts` serves the renderer in a plain
browser with a mock shell that speaks the OSC protocol (try `fail`, `long 200`, `claude`, `vim`).
Used for design QA.

## Not yet (see DESIGN.md §9)

Packaging/installers, persisted block history across relaunch, PATH completions, N-way splits,
Windows/Linux polish.
