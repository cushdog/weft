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

## 4. The weave (signature surface)

*(Re-founded July 2026 after two design reviews. Docking an input against an xterm canvas —
below it, above it, or floated at the cursor cell — always read as "typing at a static picture
of a stock terminal." The fix was a rendering-model change, not a layout change: the primary
surface is no longer a terminal canvas at all.)*

**Every command is a block.** Shell-integration hooks (OSC 133, injected per shell at spawn)
mark prompt/exec/exit boundaries in the pty stream; Weft snapshots the styled output between
them out of the engine's buffer and renders it as a native DOM flow — the **weave**:

- **Blocks, not scrollback.** Each exchange = designed command header (tinted verb/flags/
  strings, duration, timestamp, exit chip) + output that wraps and reflows like a document.
  Native momentum scrolling, real text selection, links and file paths are clickable, long
  outputs fold with a seam. Hover raises a soft card with an action rail — copy output,
  copy command, re-run, send to Claude, fold. Failed commands keep a danger wash.
  The shell's own prompt is *never rendered* — prompt regions stay out of the flow.
- **The selvage rail.** A 2px thread in the thread's hue runs down the left, brightening
  toward now. Every block ties in with a node — knot (ok), red bead + exit chip (fail),
  breathing bead (running), ✳ (interactive session). ⌘↑/↓ walks the nodes; ⌘F searches blocks.
- **The composer is the loose end of the thread** — the *next block*, not a docked bar:
  same rail, same `❯`, same type. A real `<textarea>`: click anywhere, select, edit; ⏎ runs,
  ⇧⏎ newline (bracketed paste), ↑/⌃R history, fish-style ghost (→ accepts), Tab completes
  paths against the live cwd. Submit and the line is woven into a live block above.
  **Type anywhere**: any printable key finds the composer for you.
- **Live blocks are alive.** While a command runs, its block re-reads the buffer region
  every frame — spinners, progress bars, and repainting UIs (Claude Code's ink interface)
  render in place with the real cursor drawn as a caret. The composer becomes a slim
  **conduit** (`keys pass through · ⌃C interrupt`) and keystrokes go straight to the program
  via the engine's key encoding. When the command finishes, the block is sealed with its
  exit code and duration, and the composer takes the keys back — always.
- **The stage.** Alt-screen apps (vim, htop) rise as the real grid in a designed frame —
  hue-tinted bar, app name, live timer, warm ANSI theme. On exit the stage falls, an
  `✳ interactive session` record joins the weave, and focus lands in the composer.
- **Classic view** (⌘J, or shells without hooks): the honest raw terminal, one keystroke away.
- **Password guard**: prompt heuristics (`password:`, `passphrase:`) auto-mask input in the
  conduit and keep it out of history and blocks; manual eye toggle too.

Engine note: xterm.js stays mounted full-size under the flow at opacity 0 — it parses ANSI,
tracks the alt screen, sizes the pty, and encodes keys, but it can't be clicked or typed into
outside the stage/classic views. That, plus the explicit focus handoffs above, is what killed
the "typing into a dead terminal after Claude exits" class of bugs.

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

### The hybrid weave (block states)

Open sections at rest — rhythm and the rail carry the structure, no card soup. A soft raised
card (wash + hairline) **materializes** on hover/selection with the floating action rail;
failed blocks keep a persistent danger wash so errors read at a glance; the sticky command
header keeps context while long output scrolls under it.

### Motion spec (structure, not decoration)

| Moment | Motion |
|---|---|
| Submit command | the pick is woven: new block rises 7px into the flow (240ms) |
| Command running | rail bead breathes (2.4s); live canvas repaints in place |
| Hover a block | card wash + action rail materialize (140ms fade + rise) |
| Stage rises/falls | weave recedes (dim + 0.99 scale), grid fades in/out (230ms) |
| Search hit | block flashes thread hue (900ms decay) |
| Switch thread | accents crossfade to new hue (200ms) |
| Active tab change | hue pill *slides* between sidebar rows (180ms) |
| New/closed tab | row height eases in/out (160ms) |
| Agent busy | status dot breathes (2.4s) — organic, not blinking |
| Palette/menus | 4% scale + fade (140ms) |
| Composer focus | card wash + hairline warm to thread hue (140ms) |

Durations 90/150/230ms, ease-out quart. `prefers-reduced-motion` kills all of it.

## 6. Feature inventory (v1 — all shipping now)

The weave: OSC 133/7 shell integration (zsh · bash · fish, injected at spawn), command blocks
with exit/duration/timestamp meta, live blocks with in-place repaints + real cursor, conduit
key passthrough while running, app stage for alt-screen programs, classic fallback (⌘J or
hook-less shells), block search (⌘F), block navigation (⌘↑/↓), fold seams for long output,
per-block copy/re-run/send-to-Claude, linkified URLs & paths, type-anywhere, ⌘K weave-off,
session notes (exit/restart records) in the flow.

Terminal engine: xterm.js + WebGL underlay, warm ANSI theme, 8k scrollback, ⌘±0 font size,
unicode-11 widths, OSC title → tab names, bell → attention dot, drag-drop files insert quoted
paths, in-flow session-ended row with ⏎ restart; SearchAddon ⌘F on stage/classic.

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
┌ main (Node) ────────────────────────────────┐
│ ptys.ts     node-pty spawn/write/resize     │
│             batching + flow-control (ack)   │
│ shell-      OSC 133/7/7770 hook scripts     │
│ integration (zsh ZDOTDIR shim · bash        │
│             --init-file · fish -C)          │
│ store.ts    state/settings/history JSON     │
│ sys.ts      cwd via lsof · readdir · home   │
│ menu.ts     native menu → 'menu' actions    │
│ index.ts    window · notifications · shot   │
└──────────────┬──────────────────────────────┘
        preload (contextBridge, sandboxed, typed api)
┌──────────────┴──────────────────────────────┐
│ renderer (React + zustand)                  │
│ store.ts      pure app state + pane modes   │
│ terminals.ts  xterm engine registry (outside│
│               React — PTY data never touches│
│               the render loop)              │
│ blocks.ts     the block engine: OSC marks → │
│               styled-line snapshots, live   │
│               region re-reads, subscriptions│
│ components/   Flow · Block · LiveBlock ·    │
│               Composer · Pane · Sidebar ·   │
│               Palette · Settings · Menus    │
└─────────────────────────────────────────────┘
```

Key decisions: PTY output flows registry→xterm directly (no React re-render per chunk); the
block engine snapshots *out of* xterm's buffer at OSC-133 boundaries, so finished blocks are
immutable plain data and React never sees per-chunk churn (live blocks re-read on a rAF
throttle); the xterm surface is a full-size opacity-0 underlay — pty stays sized, keys encode
correctly while commands run, and the grid only shows on the stage/classic; terminals live in
persistent wrapper divs reparented between pane and a hidden stash so buffers survive thread
switches; flow control acks prevent `yes`-style floods from drowning IPC; state persists
debounced to `userData` JSON; `sandbox: true` + CSP; browser mock (`vite.browser.config.ts` +
`browser-mock.ts`, speaking the same OSC protocol, with fake `claude`/`vim`) + `WEFT_SHOT`
for design QA.

## 8. Keyboard map (macOS)

⌘N thread · ⌘T tab · ⇧⌘T agent tab · ⌘W close · ⌘1–9 / ⇧⌘[ ] switch · ⌘P palette ·
⌘F find in blocks · ⌘K clear session · ⌘B sidebar · ⌘\ split · ⇧⌘A send to agent ·
⌘J classic terminal · ⌘I focus composer · ⌃R history · ⌘↑/↓ walk blocks · ⌘±0 font.

## 9. Later (explicitly not v1)

Persisted block history across relaunch (blocks are structured data now — natural follow-up),
tab completion from PATH/aliases, per-pane broadcast, tmux-style N-way splits, GPU ligatures,
packaging/installers (electron-builder), Linux/Windows polish, themes beyond Dusk/Dawn,
agent transcript summarization, mouse reporting for non-alt-screen apps.
