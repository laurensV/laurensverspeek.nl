import type { Ref } from 'vue'
import type { GameHandle, GameCallbacks } from '~/utils/terminalGames'
import type { Filesystem } from '~/utils/terminal/filesystem'
import type { SearchableSection } from '~/utils/terminal/search'

export interface TerminalLine {
  id: number
  type: 'input' | 'output' | 'error' | 'muted' | 'primary'
  text: string
  /** Render as trusted HTML — only ever set for content we author ourselves */
  html?: boolean
}

/** Where a command lands in `help` — anything without one falls into "misc" */
type HelpCategory = 'content' | 'files' | 'games' | 'toys' | 'system' | 'cal'

export interface TerminalCommand {
  usage?: string
  description: string
  /** Help section; declared on the command so new ones can't be forgotten */
  category?: HelpCategory
  hidden?: boolean
  /** Longer explanation + examples, shown by `man <cmd>` */
  examples?: string[]
  /** Candidates for tab-completing this command's argument. Receives the
   * partial argument typed so far, so path completion can descend into
   * directories one segment at a time. */
  argCandidates?: (partial: string) => string[]
  /** Every argument completes from argCandidates, not only the first */
  completesEveryArg?: boolean
  /** Its arguments are paths in the home filesystem ('below': and it looks at
   * everything under them), so it waits for the blog posts if it needs them.
   * 'any': its arguments don't tell where it looks, so it always waits */
  usesFiles?: 'named' | 'below' | 'any'
  /** Async commands return their promise so pipes can wait for the output */
  exec: (args: string[]) => void | Promise<void>
}

export const PAGES = ['home', 'projects', 'blog', 'about', 'cv', 'contact'] as const

/** Minimal shape of a blog post as the terminal needs it. */
interface TerminalBlogPost {
  path: string
  title: string
  date: string
  description?: string
  tags?: string[] | null
  /** Raw markdown source (kept by the collection schema's rawbody field) */
  rawbody?: string
  body: unknown
}

/**
 * Everything a command module gets from the terminal host. Command registries
 * are plain factories over this context, so they can live in small per-domain
 * modules instead of one giant composable.
 */
export interface TerminalContext {
  isOpen: Ref<boolean>
  lines: Ref<TerminalLine[]>
  history: Ref<string[]>
  /** Working directory in `~`-relative form, derived from the current route */
  cwd: Ref<string>
  push: (type: TerminalLine['type'], text: string, html?: boolean) => void
  out: (text: string) => void
  muted: (text: string) => void
  error: (text: string) => void
  link: (label: string, url: string) => void
  navigate: (page: string) => void
  /** Close the terminal overlay (Esc, navigation) */
  close: () => void
  /** The `exit` command: close the overlay AND signal the lvOS terminal window
   * (if that's where the shell is running) to close itself */
  exit: () => void
  /** Show an animated "working…" line while a command fetches; call the
   * returned stop() when done (usually in finally) */
  spin: (label: string) => () => void
  /** Whether the output is being captured (pipe, redirect, | copy) rather than
   * shown — commands leave their decoration out then, like curl's progress */
  isPiped: () => boolean
  /** Whether an argument of the running command is a pattern (`*.txt`), and not
   * a name with a star that was quoted */
  isGlob: (arg: string) => boolean
  /** Changes whenever the terminal closes: compare before and after an await
   * the shell isn't waiting for, to notice that the terminal is gone */
  session: () => number
  /** Take over the terminal with a game/editor; `name` labels it in ps/top */
  startGame: (create: (callbacks: GameCallbacks) => GameHandle, name?: string) => void
  /** The running game/editor as a killable process (null when idle) */
  game: {
    name: () => string | null
    stop: () => void
  }
  colorMode: { preference: string, value: string }
  identity: {
    name: Ref<string>
    set: (raw: string) => string | null
  }
  accent: {
    current: Ref<string>
    names: string[]
    set: (name: string) => boolean
    applyCustom: (h: number, s: number, l: number) => void
  }
  effects: {
    matrix: Ref<boolean>
    train: Ref<boolean>
    bootReplay: Ref<boolean>
    party: Ref<boolean>
    crt: Ref<boolean>
    destruct: Ref<boolean>
    boss: Ref<boolean>
    fireworks: Ref<boolean>
    toggleCrt: (on?: boolean) => boolean
  }
  fetchPosts: () => Promise<TerminalBlogPost[]>
  /** Heading-level sections with plain text content, for full-text search */
  fetchSearchSections: () => Promise<SearchableSection[]>
  /** Shell environment variables ($USER, $PWD, …), mutable via `export` */
  env: Ref<Record<string, string>>
  /** User-defined command aliases, mutable via `alias name=value` */
  aliases: Ref<Record<string, string>>
  /** The visitor's persistent home filesystem (mkdir/touch/echo>/rm/cat) */
  files: Ref<Filesystem>
  /** Current directory inside the home filesystem ('' = home) */
  fsCwd: Ref<string>
  /** Run script lines sequentially (used by `sh`); chains and pipes included */
  runScript: (lines: string[]) => Promise<void>
  /** Run one line through the shell exactly as if the visitor typed it —
   * queued behind whatever is running (the pair host executes a granted
   * guest's command through this) */
  run: (input: string, pane?: number) => void
  /** tmux-style panes: commands can split, clear and report the pane count */
  panes: {
    split: (dir: 'cols' | 'rows') => boolean
    count: () => number
    clearActive: () => void
  }
  /** The full merged registry — for help, secrets, man and aliases */
  getCommands: () => Record<string, TerminalCommand>
}
