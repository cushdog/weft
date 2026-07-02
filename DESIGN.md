# Weft — Design & Product Plan

*A calm, thread-based terminal for the AI era. Electron + TypeScript.*

---

## 1. Thesis

Terminals treat every session as an anonymous tab in a flat row. But real work isn't flat:
you run **one Claude Code session per task**, plus a handful of terminals *about that task* —
a dev server, a test watcher, a scratch shell. The terminal should model that.

**Weft organizes the terminal around *threads of work*.** A thread is a named, color-dyed
group holding one AI session and its satellite terminals. The name is the metaphor: on a loom,
the *warp* threads run long, and the **weft** is the thread woven across them that holds the
cloth together.

Three commitments:

1. **Threads, not tab soup.** A sidebar of named thread groups; each holds its tabs.
   One glance answers "what's running, and for which task?"
2. **The prompt is a text editor.** A persistent composer line you can click into and edit
   naturally — caret anywhere, select, multi-line — no modal, no readline gymnastics.
3. **Calm craft over spectacle.** Warm ink surfaces, one quiet accent system, motion that
   explains structure. The 2026 bar ("it feels like Linear") — not a neon sign.

## 2. Research notes (July 2026)

- **Warp**: modern feel comes from the *editor-grade input* and block model — input is a real
  text field, not a readline emulation. GPU-rendered. Validates the composer as centerpiece.
- **Ghostty**: modern feel comes from *restraint* — speed, beautiful text, native calm, zero chrome
  theater. Validates performance (WebGL renderer) and quiet chrome.
- **2026 UI direction**: calm interfaces; motion as structure (confirm what happened, guide focus),
  not decoration; AI as invisible infrastructure; "will this reduce effort?" over "is this exciting?"

## 3. The organizing model

```
Thread  ("checkout flow", sage)          ← named task, owns a hue
 ├─ ✳ claude          (agent tab)        ← the AI session for this task
 ├─ $ vitest --watch  (shell tab)
 └─ $ dev server      (shell tab)

Thread  ("infra bake", sky)
 ├─ $ terraform
 └─ $ logs
```

- **Thread** = workspace group. Has a name, a hue (from a fixed chalk palette), a default cwd,
  optional pinned tab + split, its own command history (shared by sibling tabs — context travels).
- **Tab** = one PTY. Kind `shell` or `agent` (agent = auto-runs `claude`; shown with a ✳ glyph).
- **Split view**: pin the agent tab to the right pane; browse sibling tabs on the left.
  *Watch Claude work while you drive the other terminals.* This is the AI-workflow money shot.
- **Attention model**: per-tab status — busy (output flowing), unread (output while unfocused),
  attention (agent went quiet after working = probably waiting for you). Optional macOS
  notification when an agent looks ready and the window is unfocused.
- **Send to agent** (⇧⌘A): select text in any tab — an error, a diff, a path — and send it
  straight into the thread's Claude tab as a paste. No copy/switch/paste dance.

## 4. The live edge (signature interaction)

*(Redesigned July 2026 after a design review: the docked input strip read as "sending text
at a static thing." Research direction: conversational UIs put the input at the live edge of
the stream; block editors give history structure; Arc/Figma float chrome over content instead
of framing it. The composer now lives inside the terminal.)*

The composer is a *real* `<textarea>` rendered **inside the terminal at the exact cursor
cell**, continuing the shell's own prompt — you type in the stream, not into a dock:

- The input rides the cursor: it sits right after the prompt, follows the live edge as
  output streams, and your submitted line becomes output *in place* — no teleporting text.
- A faint thread-hue **live-row band** (with a 2px edge tick at the sheet's border) marks
  "now" against history. On a bare line the composer brings its own thread-hued `❯`.
- A **gutter rail** runs along the left — a hairline warp thread with a tick per submitted
  command, so scrollback reads as blocks, not a wall of text. ⌘↑/↓ jumps between them.
- Scroll into history and the input clips away; a floating **"↓ live edge"** pill returns
  you to now. Typing while scrolled snaps back automatically.
- Quiet helpers (mask toggle, key hints) float in the sheet's corner only while composing.
- Click anywhere in it, select, edit — it's a text editor, no modal.
- **Enter** runs (sent to the PTY); **⇧Enter** newline; multi-line sends via bracketed paste.
- **↑/↓** walk history at the line boundaries; **⌃R** opens an inline fuzzy history menu
  (a dropdown anchored to the composer — never a modal).
- **Ghost autosuggest** from thread history (fish-style), accept with →.
- **Tab** completes file paths against the tab's live cwd.
- **Auto raw mode**: when a full-screen app runs (vim, htop, *Claude Code itself*), the alternate
  screen buffer is detected, the composer slides away, and keys pass through raw. It returns when
  the app exits. ⌘J toggles it manually; ⌘I focuses it.
- **Password guard**: prompt heuristics (`password:`, `passphrase:`) auto-mask the input and
  keep it out of history; manual eye toggle too.

## 5. Design language — "ink & undyed linen"

**Rejected defaults** (per design review): cream+terracotta editorial, near-black+acid-green
hacker, broadsheet hairlines. Also rejected: glassmorphism and neon gradients.

**Chosen direction**: a loom at night. Warm ink surfaces (charcoal with a red-yellow cast, never
blue-black), text the color of undyed linen, brass as the base accent — and the **signature: the
interface is dyed by the thread you're holding.** Each thread's chalk hue runs through the active
tab indicator, the composer's prompt glyph, focus rings, selection — and crossfades when you
switch threads. Color *is* information (which task am I in?), not decoration.

### Tokens (Dusk, default)

| Role | Value |
|---|---|
| Terminal field | `#100F0D` |
| App / panel / raised | `#151412` / `#191715` / `#1E1C19` |
| Border hairline / strong | `rgba(255,255,255,.06)` / `.11` |
| Text high / mid / muted / faint | `#EBE7DE` / `#C9C4B9` / `#8F8A7E` / `#5F5B52` |
| Accent (brass) | `#D3A95C`, ink-on-accent `#181206` |
| Danger / ok / info | `#D97F70` / `#9DBA82` / `#8FAEC9` |

**Thread hues (chalk)**: brass `#D3A95C` · sage `#A3BE8A` · sky `#89A9C9` · rose `#D98A80` ·
mauve `#BD93BD` · sea `#8CBFB4`.

**ANSI palette**: custom warm-tuned 16 colors (coral red, sage green, brass yellow, dusty blue,
mauve magenta, eucalyptus cyan) — legible on `#100F0D`, no pure primaries.

**Dawn** (light theme): warm paper `#F2EFE7`, ink text, same hue system darkened.

### Type

- **JetBrains Mono Variable** — terminal, and *all display moments*: wordmark, empty states,
  section labels (10px caps, wide tracking), kbd chips, cwd. The app speaks in the terminal's
  own voice; that's the personality face.
- **Inter Variable** — small UI labels only (tabs, menus, settings) for density and legibility.
- Scale: 13px terminal · 13px UI body · 11px meta · 10px caps labels. Dense, pro-tool rhythm.

### Space & chrome

- Frameless window, `hiddenInset` traffic lights over the sidebar.
- **The terminal is a sheet**: each pane is one continuous rounded canvas (radius 14,
  hairline border, soft shadow) floating on the app surface. No stacked slabs — the
  header floats *over* the sheet on a scrim gradient, and the prompt lives *inside* it.
  Focus tints the sheet's border with the thread hue.
- Hairline borders for structure; shadows only on floating layers (palette, menus) and
  the sheets themselves.
- 4px grid; sidebar rows 28px; floating pane header 46px; radii 6/10/14.

### Motion spec (structure, not decoration)

| Moment | Motion |
|---|---|
| Submit command | the line stays put and becomes output; a gutter tick settles in (240ms) |
| Live edge moves | band glides to the new row (90ms) |
| Switch thread | accents crossfade to new hue (200ms) |
| Active tab change | hue pill *slides* between sidebar rows (180ms) |
| New/closed tab | row height eases in/out (160ms) |
| Agent busy | status dot breathes (2.4s) — organic, not blinking |
| Palette/menus | 4% scale + fade (140ms) |
| Composer focus | hairline warms to thread hue (160ms) |

Durations 90/150/230ms, ease-out quart. `prefers-reduced-motion` kills all of it.

## 6. Feature inventory (v1 — all shipping now)

Terminal engine: xterm.js + WebGL, warm ANSI theme, 8k scrollback, ⌘F search with highlights +
match count, clickable links, ⌘K clear, ⌘±0 font size, unicode-11 widths, OSC title → tab names,
bell → attention dot, drag-drop files insert quoted paths, exit overlay with ⏎ restart.

Threads/tabs: create/rename (inline, no modal)/close/reorder (pointer drag), hue picker,
collapse, per-thread history (persisted), move tab between threads, duplicate tab (keeps cwd),
pin + split (draggable ratio), session restore on relaunch (layout + cwds; agent tabs restore
with `claude -c` pre-filled in the composer).

AI workflow: agent tabs, busy/unread/attention states, agent-idle notification (click focuses the
tab), send-selection-to-agent (⇧⌘A), send-composer-draft-to-agent.

Chrome: command palette (⌘P — actions, tab jump, theme, recent commands), settings slide-over
(theme, font, cursor, shell, claude command, notifications, copy-on-select), custom context
menus, toasts, welcome card (first run, dies on first command), Dusk/Dawn themes.

## 7. Architecture

```
┌ main (Node) ─────────────────────────────┐
│ ptys.ts   node-pty spawn/write/resize    │
│           batching + flow-control (ack)  │
│ store.ts  state/settings/history JSON    │
│ sys.ts    cwd via lsof · readdir · home  │
│ menu.ts   native menu → 'menu' actions   │
│ index.ts  window · notifications · shot  │
└──────────────┬───────────────────────────┘
        preload (contextBridge, sandboxed, typed api)
┌──────────────┴───────────────────────────┐
│ renderer (React + zustand)               │
│ store.ts      pure app state             │
│ terminals.ts  xterm registry (outside    │
│               React — PTY data never     │
│               touches the render loop)   │
│ components/   Sidebar · Pane · Composer  │
│               Palette · Settings · Menus │
└──────────────────────────────────────────┘
```

Key decisions: PTY output flows registry→xterm directly (no React re-render per chunk); terminals
live in persistent wrapper divs reparented between pane and a hidden stash so buffers survive
thread switches; flow control acks prevent `yes`-style floods from drowning IPC; state persists
debounced to `userData` JSON; `sandbox: true` + CSP; dev-only screenshot harness (`WEFT_SHOT`)
for design QA.

## 8. Keyboard map (macOS)

⌘N thread · ⌘T tab · ⇧⌘T agent tab · ⌘W close · ⌘1–9 / ⇧⌘[ ] switch · ⌘P palette ·
⌘F find · ⌘K clear · ⌘B sidebar · ⌘\ split · ⇧⌘A send to agent · ⌘J composer on/off ·
⌘I focus composer · ⌃R history · ⌘↑/↓ jump between commands · ⌘±0 font.

## 9. Later (explicitly not v1)

Shell-integration blocks (OSC 133), tab completion from PATH/aliases, per-pane broadcast,
tmux-style N-way splits, GPU ligatures, packaging/installers (electron-builder), Linux/Windows
polish, themes beyond Dusk/Dawn, agent transcript summarization.
