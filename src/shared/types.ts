// Shared contracts between main, preload, and renderer.

export type TabKind = 'shell' | 'agent'
export type ThreadHue = 'brass' | 'sage' | 'sky' | 'rose' | 'mauve' | 'sea'
export type ThemeName = 'dusk' | 'dawn'

export interface TabState {
  id: string
  kind: TabKind
  title: string
  /** true once the user renames manually — OSC titles stop overwriting it */
  userTitled: boolean
  cwd: string
  composerOn: boolean
}

export interface ThreadState {
  id: string
  name: string
  hue: ThreadHue
  cwd: string
  tabs: TabState[]
  activeTabId: string | null
  pinnedTabId: string | null
  splitOn: boolean
  splitRatio: number
  collapsed: boolean
}

export interface PersistedState {
  version: 1
  threads: ThreadState[]
  activeThreadId: string | null
  sidebarWidth: number
  sidebarOpen: boolean
}

export interface Settings {
  theme: ThemeName
  fontSize: number
  cursorStyle: 'bar' | 'block' | 'underline'
  cursorBlink: boolean
  copyOnSelect: boolean
  scrollback: number
  /** empty string = use $SHELL */
  shell: string
  claudeCommand: string
  notifyOnAgentIdle: boolean
  welcomed: boolean
}

export const defaultSettings: Settings = {
  theme: 'dusk',
  fontSize: 13,
  cursorStyle: 'bar',
  cursorBlink: true,
  copyOnSelect: false,
  scrollback: 8000,
  shell: '',
  claudeCommand: 'claude',
  notifyOnAgentIdle: true,
  welcomed: false
}

// ---------------------------------------------------------------- IPC shapes

export interface PtySpawnRequest {
  cwd: string
  cols: number
  rows: number
  kind: TabKind
  /** written to the pty (with \r) shortly after the shell produces output */
  autoCommand?: string
  shellOverride?: string
}

export interface PtySpawnResult {
  id?: string
  pid?: number
  /** which shell-integration hooks were injected, if any */
  integration?: 'zsh' | 'bash' | 'fish' | null
  error?: string
}

export interface PtyDataEvent {
  id: string
  data: string
}

export interface PtyExitEvent {
  id: string
  exitCode: number
}

export interface DirEntry {
  name: string
  isDir: boolean
}

export interface NotifyRequest {
  title: string
  body: string
  threadId: string
  tabId: string
}

export interface FocusTabEvent {
  threadId: string
  tabId: string
}

export interface WeftFlags {
  demo: boolean
  shot: boolean
  shotState: string
}

export interface LoadedData {
  state: PersistedState | null
  settings: Settings
  history: Record<string, string[]>
}

// ------------------------------------------------------------- preload api

export interface WeftApi {
  platform: string
  flags: WeftFlags
  pty: {
    spawn(req: PtySpawnRequest): Promise<PtySpawnResult>
    write(id: string, data: string): void
    resize(id: string, cols: number, rows: number): void
    kill(id: string): void
    ack(id: string, n: number): void
    onData(cb: (e: PtyDataEvent) => void): () => void
    onExit(cb: (e: PtyExitEvent) => void): () => void
  }
  sys: {
    cwd(pid: number): Promise<string | null>
    readDir(dir: string): Promise<DirEntry[]>
    home(): Promise<string>
    /** resolves a DOM File (from drag & drop) to its filesystem path */
    pathForFile(file: unknown): string
  }
  store: {
    load(): Promise<LoadedData>
    saveState(s: PersistedState): void
    saveSettings(s: Settings): void
    appendHistory(threadId: string, command: string): void
  }
  app: {
    onMenu(cb: (action: string) => void): () => void
    onFocusTab(cb: (e: FocusTabEvent) => void): () => void
    notify(req: NotifyRequest): void
    shotReady(): void
  }
}
