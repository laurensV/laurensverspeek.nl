import type { GameHandle, GameCallbacks } from '~/utils/terminalGames'
import type { TerminalLine, TerminalCommand, TerminalContext } from '~/utils/terminal/types'
import { createContentCommands } from '~/utils/terminal/contentCommands'
import { createSystemCommands } from '~/utils/terminal/systemCommands'
import { createFunCommands } from '~/utils/terminal/funCommands'
import { applyFilter, lineText } from '~/utils/terminal/pipeline'
import { completeInput } from '~/utils/terminal/completion'
import { nearestCommand } from '~/utils/terminal/nearestCommand'
import { createPager } from '~/utils/terminal/pager'
import { escapeHtml } from '~/utils/escapeHtml'
import { writeClipboard } from '~/utils/clipboard'
import { loadHistory, saveHistory } from '~/utils/terminal/history'
import { planLine, planRun } from '~/utils/terminal/planRun'
import { shouldRunNext } from '~/utils/terminal/chain'
import type { ChainOp, ChainSegment } from '~/utils/terminal/chain'
import { writeFileAt, isGlob } from '~/utils/terminal/filesystem'
import { seedBlogPosts, wireTerminalStorage } from '~/utils/terminal/terminalStorage'
import { touchesPosts } from '~/utils/terminal/siteFs'
import { paneOrder, canSplit, nextFocus, focusAfterClose } from '~/utils/terminal/panes'
import type { SplitDir } from '~/utils/terminal/panes'
import { greetingLine } from '~/utils/terminal/greeting'
import { shellError } from '~/utils/terminal/errors'
import type { Filesystem } from '~/utils/terminal/filesystem'
import { profile } from '~/data/profile'

export type { TerminalLine } from '~/utils/terminal/types'

let lineId = 0
// tmux-style pane ids stay unique across splits for the whole visit
let paneIdCounter = 1

// Game state lives at module scope: only ever touched client-side,
// and shared by every useTerminal() caller.
const activeGame = shallowRef<GameHandle | null>(null)
const gameFrame = ref('')
// what's running, for the process table (ps/kill and the lvOS task manager)
const activeGameName = ref('game')
// bumped every time the terminal closes, so a game or editor whose code was
// still loading (or waiting for a permission) knows its terminal is gone
let session = 0

/**
 * Shared terminal state + command interpreter.
 * State lives in useState so the navbar, footer and overlay all talk to the
 * same terminal instance. The commands themselves are defined in per-domain
 * modules under app/utils/terminal/.
 */
export function useTerminal() {
  const isOpen = useState(STATE_KEYS.terminalOpen, () => false)
  // the last command, reflected in the browser tab by plugins/terminalTab.client.ts
  // until the terminal closes
  const tabCommand = useState<string | null>(STATE_KEYS.terminalCommand, () => null)
  const lines = useState<TerminalLine[]>(STATE_KEYS.terminalLines, () => [])
  const history = useState<string[]>(STATE_KEYS.terminalHistory, () => [])

  // tmux-style panes: pane 0 is the classic transcript above; extras carry
  // their own scrollback. All panes share the one shell (history, env, fs) —
  // the same way real tmux panes share the OS.
  const extraPanes = useState<{ id: number, lines: TerminalLine[] }[]>(STATE_KEYS.terminalPanes, () => [])
  const activePane = useState(STATE_KEYS.terminalActivePane, () => 0)
  const paneDir = useState<SplitDir>(STATE_KEYS.terminalPaneDir, () => 'cols')

  const router = useRouter()
  const nuxtApp = useNuxtApp()
  // the auto-incrementing site version, baked at build (see nuxt.config.ts)
  const buildVersion = useRuntimeConfig().public.buildVersion

  // current directory inside the home filesystem ('' = home). The prompt is
  // purely filesystem-driven — the same shell shows the same place whether it
  // opened as the site overlay or inside an lvOS window.
  const fsCwd = useState(STATE_KEYS.terminalFsCwd, () => '')
  const cwd = computed(() => (fsCwd.value ? `~/${fsCwd.value}` : '~'))
  const colorMode = useColorMode()
  const effectFlags = useEffectFlags()
  const { accent, accents, setAccent, applyCustom: applyCustomAccent } = useAccent()
  const { name: identityName, setName } = useIdentity()

  // command history survives visits (restored once, then kept in shared state)
  const restored = loadHistory()
  if (restored) history.value = restored

  // output sink indirection: pipes temporarily capture lines instead of printing
  let sink: ((line: TerminalLine) => void) | null = null
  // a command's "exit status": did it print an error line while running? Chains
  // (`&&` / `||`) short-circuit on this.
  let runFailed = false

  // the transcript array of one pane (0 = the classic shared one)
  const paneLines = (id: number): TerminalLine[] =>
    id === 0 ? lines.value : extraPanes.value.find((pane) => pane.id === id)?.lines ?? lines.value

  // real terminals don't remember forever either — without a cap the transcript
  // grows unbounded for the whole session (tail -f alone feeds it ~1.2 lines/s)
  const SCROLLBACK_MAX = 1500

  // the pane the running line was typed in: async output belongs there, even
  // when the focus has moved on by the time it arrives
  let runningPane: number | null = null
  // quoted patterns of the running command (see RunPlan)
  let literals: string[] = []
  // the terminal session the running line started in (see `session`)
  let runningSession: number | null = null

  const writeToPane = (line: TerminalLine, paneId = runningPane ?? activePane.value) => {
    const pane = paneLines(paneId)
    pane.push(line)
    if (pane.length > SCROLLBACK_MAX) pane.splice(0, pane.length - SCROLLBACK_MAX)
  }
  const push = (type: TerminalLine['type'], text: string, html = false) => {
    const line: TerminalLine = { id: lineId++, type, text, html }
    if (type === 'error') runFailed = true
    // errors are the shell's stderr: they show up on screen instead of
    // disappearing into the pipe, file or clipboard the output goes to
    if (sink && type !== 'error') {
      sink(line)
      return
    }
    writeToPane(line)
  }
  // ^C must reach the visible transcript even while an async command holds a
  // capture sink open (`| copy`, `> file`, `| jq`) — routing it through push()
  // would divert the echo into the captured output and corrupt the
  // clipboard/file/filter with a stray ^C line.
  const pushDirect = (type: TerminalLine['type'], text: string) =>
    writeToPane({ id: lineId++, type, text, html: false }, activePane.value)
  const out = (text: string) => push('output', text)
  const muted = (text: string) => push('muted', text)
  const error = (text: string) => push('error', text)
  const link = (label: string, url: string) => {
    // callers pass authored data today, but escape anyway so a future caller
    // handing us a fetched title or url can't inject
    const href = /^(https?:)?\/\//i.test(url) || url.startsWith('/') || url.startsWith('mailto:') || url.startsWith('#') ? url : '#'
    push('output', `<a href="${escapeHtml(href)}" target="_blank" rel="noopener">${escapeHtml(label)}</a>`, true)
  }

  const greet = () => {
    push('primary', `Welcome to ${profile.domain} ${buildVersion}`)
    muted(greetingLine(new Date().getHours()))
    muted(`Type 'help' to see available commands, 'exit' or Esc to close.`)
  }

  const open = () => {
    if (!lines.value.length) greet()
    isOpen.value = true
  }

  const close = () => {
    session++
    activeGame.value?.stop()
    activeGame.value = null
    isOpen.value = false
    tabCommand.value = null
  }
  const toggle = () => (isOpen.value ? close() : open())

  // `exit` closes the overlay AND bumps this signal, which the lvOS terminal
  // window watches to close itself (the window isn't gated by isOpen)
  const exitSignal = useState(STATE_KEYS.terminalExit, () => 0)
  const exit = () => {
    exitSignal.value++
    close()
  }

  const startGame = (create: (callbacks: GameCallbacks) => GameHandle, name = 'game') => {
    // closed while the game's code was still loading: don't start it unseen
    if (runningSession !== null && runningSession !== session) return
    // stop any game already running, or its timers keep firing and clobber the
    // new one's frames (reachable via `sh` scripts that launch two games)
    activeGame.value?.stop()
    activeGameName.value = name
    activeGame.value = create({
      onFrame: (frame) => (gameFrame.value = frame),
      onEnd: (endLines) => {
        activeGame.value = null
        gameFrame.value = ''
        endLines.forEach(out)
      }
    })
  }

  // the running game/editor as a killable process (ps/kill, lvOS task manager)
  const game = {
    name: () => (activeGame.value ? activeGameName.value : null),
    stop: () => {
      activeGame.value?.stop()
      activeGame.value = null
      gameFrame.value = ''
    }
  }

  // braille spinner label shown under the transcript while a command fetches
  const spinnerLabel = useState(STATE_KEYS.terminalSpinner, () => '')
  const spin = (label: string) => {
    spinnerLabel.value = label
    return () => {
      if (spinnerLabel.value === label) spinnerLabel.value = ''
    }
  }

  // ctrl+c: like a real shell — quit a running game, cancel a fetching command's
  // spinner, or just abandon the half-typed line, echoing ^C each time. Returns
  // what it acted on so the console can reset its own input state. (An async
  // command's promise can't truly be killed, but dropping the spinner and
  // printing ^C gives the interrupt back to the user.)
  const interrupt = (partial = ''): 'game' | 'command' | 'line' => {
    if (activeGame.value) {
      activeGame.value.stop()
      activeGame.value = null
      gameFrame.value = ''
      pushDirect('input', '^C')
      return 'game'
    }
    if (spinnerLabel.value) {
      spinnerLabel.value = ''
      pushDirect('input', '^C')
      return 'command'
    }
    pushDirect('input', `${partial}^C`)
    return 'line'
  }

  const navigate = (page: string) => {
    const target = page === 'home' || page === '~' || page === '/' ? '/' : `/${page}`
    out(`Navigating to ${target} ...`)
    void router.push(target)
    setTimeout(close, 400)
  }

  const ctx: TerminalContext = {
    isOpen,
    lines,
    history,
    cwd,
    push,
    out,
    muted,
    error,
    link,
    navigate,
    close,
    exit,
    spin,
    isPiped: () => sink !== null,
    isGlob: (arg) => isGlob(arg) && !literals.includes(arg),
    session: () => session,
    startGame,
    game,
    colorMode,
    identity: {
      name: identityName,
      set: setName
    },
    accent: {
      current: accent,
      names: accents.map((a) => a.name),
      set: (name: string) => setAccent(name) !== undefined,
      applyCustom: applyCustomAccent
    },
    effects: effectFlags,
    // commands run from event handlers, outside the Nuxt instance — wrap
    // queryCollection so it still finds the app context
    fetchPosts: () =>
      nuxtApp.runWithContext(() => queryCollection('blog').order('date', 'DESC').all()),
    fetchSearchSections: () =>
      nuxtApp.runWithContext(() => queryCollectionSearchSections('blog')),
    env: useState<Record<string, string>>(STATE_KEYS.terminalEnv, () => ({
      USER: identityName.value,
      HOME: `/home/${identityName.value}`,
      PWD: '~',
      SHELL: 'lvsh',
      HOST: profile.domain
    })),
    aliases: useState<Record<string, string>>(STATE_KEYS.terminalAliases, () => ({
      ll: 'ls',
      cls: 'clear'
    })),
    files: useState<Filesystem>(STATE_KEYS.terminalFs, () => ({})),
    fsCwd,
    // defined below; command exec only ever runs after setup completes
    runScript: (scriptLines) => runScript(scriptLines),
    run: (input, pane) => run(input, pane),
    panes: {
      split: (dir) => splitPane(dir),
      count: () => paneIds.value.length,
      clearActive: () => {
        paneLines(runningPane ?? activePane.value).length = 0
      }
    },
    getCommands: () => commands
  }

  // restore + persist the fs/aliases/env, seed the site pages, sync $PWD/$USER,
  // and warn on a full localStorage (see terminalStorage)
  wireTerminalStorage(ctx, { identityName, cwd })

  // no prototype: `constructor` must be a command that isn't found
  const commands = Object.assign(
    Object.create(null) as Record<string, TerminalCommand>,
    createSystemCommands(ctx),
    createContentCommands(ctx),
    createFunCommands(ctx)
  )

  const commandNames = Object.keys(commands).filter((name) => !commands[name]!.hidden)

  const { trackEvent } = useAnalytics()

  const makeLine = (text: string): TerminalLine => ({ id: lineId++, type: 'output', text })

  /**
   * Run one chain segment: parse/expand (pure), then execute with pipes,
   * redirect and the `| copy` sink. Returns whether the command succeeded
   * (printed no error line) so chains can short-circuit.
   */
  const runSegment = async (segment: string): Promise<boolean> => {
    runFailed = false
    const plan = planRun(segment, { env: ctx.env.value })
    const { name, args, pipeStages, toClipboard, toPager, redirectFile, append } = plan
    literals = plan.literals

    const command = commands[name.toLowerCase()]
    if (!command) {
      error(shellError(`command not found: ${name}`))
      const guess = nearestCommand(name, commandNames)
      if (guess) muted(`Did you mean '${guess}'? (or type 'help')`)
      else muted(`Type 'help' for available commands.`)
      return false
    }
    trackEvent(analyticsEvents.terminalCommand(name))
    tabCommand.value = name.toLowerCase()

    // the posts start loading when the terminal opens, so the first command can
    // be ahead of them
    const readsPosts = command.usesFiles === 'any' || (command.usesFiles
      && touchesPosts(ctx.fsCwd.value, args, { below: command.usesFiles === 'below', isGlob: ctx.isGlob }))
    if (readsPosts || (redirectFile && touchesPosts(ctx.fsCwd.value, [redirectFile]))) {
      const done = spin('reading ~/blog ...')
      await seedBlogPosts(ctx.files, ctx.fetchPosts)
      done()
    }

    if (!pipeStages.length && !redirectFile && !toClipboard && !toPager) {
      await command.exec(args)
      return !runFailed
    }

    // capture the command's output to run through filters and/or a redirect
    const captured: TerminalLine[] = []
    // a script line inside `sh x.sh > out` hands its own result on to the sink
    // around it, so put that one back afterwards
    const outerSink = sink
    sink = (line) => captured.push(line)
    const finish = () => {
      sink = outerSink
      let result = captured
      for (const stage of pipeStages) {
        const filtered = applyFilter(result, stage, makeLine)
        if ('error' in filtered) {
          error(filtered.error)
          return
        }
        result = filtered.lines
      }
      if (toClipboard && result.length) {
        const text = result.map(lineText).join('\n')
        void writeClipboard(text)
          .then((ok) => ok
            ? muted(`copied ${result.length} line${result.length === 1 ? '' : 's'} to the clipboard`)
            : error('copy: the clipboard said no'))
        return
      }
      // nothing but an error: leave the target alone rather than emptying it
      if (runFailed && !result.length) return
      if (redirectFile) {
        const written = writeFileAt(
          ctx.files.value,
          ctx.fsCwd.value,
          redirectFile,
          result.map(lineText).join('\n'),
          append
        )
        if ('error' in written) return error(`lvsh: ${written.error}`)
        ctx.files.value = written.files
        return
      }
      if (toPager) {
        // page the output in a less-style takeover instead of dumping it
        const textLines = result.flatMap((line) => lineText(line).split('\n'))
        if (!textLines.length) return muted('(no output)')
        startGame((callbacks) => createPager(textLines, callbacks), 'less')
        return
      }
      if (!result.length) muted('(no output)')
      // route through writeToPane so a large piped result (e.g. `seq … | cat`)
      // still respects SCROLLBACK_MAX instead of pushing straight to the pane
      result.forEach((line) => (outerSink ? outerSink(line) : writeToPane(line)))
    }
    try {
      await command.exec(args)
      finish()
      return !runFailed
    } catch (err) {
      // a failed command must still release the capture sink, or the next queued
      // command would write into this one's captured array
      sink = outerSink
      throw err
    }
  }

  /** Run a line's commands in order, honouring && / || / ; */
  const runSegments = async (segments: ChainSegment[]) => {
    let ok = true
    let op: ChainOp | null = null
    for (const segment of segments) {
      if (op === null || shouldRunNext(op, ok)) ok = await runSegment(segment.cmd)
      op = segment.op
    }
  }

  const executeLine = async (input: string) => {
    const plan = planLine(input, { aliases: ctx.aliases.value, history: history.value })
    if ('error' in plan) {
      error(plan.error)
      return
    }
    if (plan.expanded) muted(plan.commandLine) // echo what actually runs
    history.value.push(plan.commandLine)
    saveHistory(history.value)
    await runSegments(plan.segments)
  }

  // Commands run one at a time. An async command (curl, weather, git log) emits
  // its output after an await, while `sink`/`runFailed` are single closure
  // variables; letting a second command run in that gap corrupted the first's
  // pipe/redirect (a `curl | jq` could dump raw JSON, or `> file` write empty).
  // Chaining every line onto one promise keeps the capture sink to one owner.
  let runQueue: Promise<void> = Promise.resolve()

  const run = (input: string, pane = activePane.value) => {
    const trimmed = input.trim()
    writeToPane({ id: lineId++, type: 'input', text: trimmed }, pane)
    if (!trimmed) return
    const typedIn = session
    runQueue = runQueue.then(() => {
      runningPane = pane
      runningSession = typedIn
      return executeLine(trimmed)
    }).catch(() => {
      // a throw is a bug in a command: say something, and don't let it wedge
      // the queue for every later one
      error(shellError('that command crashed — sorry. (`bug` reports it)'))
    }).finally(() => {
      runningPane = null
      runningSession = null
    })
  }

  const complete = (input: string): string[] => completeInput(input, commandNames, commands)

  // `sh` script runner: execute lines sequentially with an sh -x style trace.
  // The depth guard turns fork bombs into a joke instead of a hang.
  let scriptDepth = 0
  const runScript = async (scriptLines: string[]) => {
    if (scriptDepth >= 3) {
      error('sh: maximum script recursion reached — nice fork bomb though.')
      return
    }
    scriptDepth++
    try {
      for (const raw of scriptLines) {
        const trimmed = raw.trim()
        if (!trimmed || trimmed.startsWith('#')) continue
        // the trace is for the screen, like sh -x: it stays out of `> file`
        writeToPane({ id: lineId++, type: 'muted', text: `+ ${trimmed}` })
        const plan = planLine(trimmed, { aliases: ctx.aliases.value, history: history.value })
        if ('error' in plan) {
          error(plan.error)
          continue
        }
        await runSegments(plan.segments)
      }
    } finally {
      scriptDepth--
    }
  }

  // ── tmux-style pane management ────────────────────────────────────────────
  const paneIds = computed(() => paneOrder(extraPanes.value.map((pane) => pane.id)))

  const splitPane = (dir: SplitDir): boolean => {
    if (!canSplit(paneIds.value.length)) return false
    if (!extraPanes.value.length) paneDir.value = dir
    const id = paneIdCounter++
    extraPanes.value = [...extraPanes.value, {
      id,
      lines: [{ id: lineId++, type: 'muted', text: '(new pane — same shell, own scrollback. ctrl+b x closes it.)' }]
    }]
    activePane.value = id
    return true
  }

  const closePane = (id: number): 'closed' | 'root' => {
    if (id === 0) return 'root'
    const order = paneIds.value
    extraPanes.value = extraPanes.value.filter((pane) => pane.id !== id)
    if (activePane.value === id) activePane.value = focusAfterClose(order, id)
    return 'closed'
  }

  const panes = {
    ids: paneIds,
    active: activePane,
    dir: paneDir,
    linesFor: paneLines,
    clear: (id: number) => {
      if (id === 0) lines.value = []
      else {
        const pane = extraPanes.value.find((entry) => entry.id === id)
        if (pane) pane.lines = []
      }
    },
    split: splitPane,
    close: closePane,
    focusStep: (step: 1 | -1) => {
      activePane.value = nextFocus(paneIds.value, activePane.value, step)
    },
    setActive: (id: number) => {
      if (paneIds.value.includes(id)) activePane.value = id
    }
  }

  // files is shared with the lvOS Files app, which browses the same home fs;
  // game is exposed so the lvOS task manager can list and kill it
  return { isOpen, lines, history, cwd, open, close, toggle, run, interrupt, complete, greet, activeGame, gameFrame, spinnerLabel, files: ctx.files, panes, game }
}
