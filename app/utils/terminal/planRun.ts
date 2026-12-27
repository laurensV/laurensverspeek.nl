import { expandEnv, parseCommandLine, splitOutputRedirect } from '~/utils/terminal/pipeline'
import { quotedGlobs } from '~/utils/terminal/quotes'
import { expandHistory } from '~/utils/terminal/history'
import { expandAliases, splitChain } from '~/utils/terminal/chain'
import type { ChainSegment } from '~/utils/terminal/chain'

// The pure front half of the terminal's run(). planLine turns a typed line into
// the commands to run (history expansion, chain operators, aliases); planRun
// turns one of those into a command with its pipes, redirect and sinks. No side
// effects — so it is all unit-testable without a terminal.

export interface LinePlan {
  /** The line to record in history + echo when expansion changed it */
  commandLine: string
  /** Whether history expansion rewrote the input (echo it) */
  expanded: boolean
  segments: ChainSegment[]
}

export function planLine(
  input: string,
  ctx: { aliases: Record<string, string>, history: string[] }
): { error: string } | LinePlan {
  // history first, on the whole line: `!!` may bring back a chain
  const expansion = expandHistory(input, ctx.history)
  if ('error' in expansion) return expansion
  const chain = splitChain(expansion.expanded)
  if ('error' in chain) return chain
  const resolved = expandAliases(chain.segments, ctx.aliases)
  if ('error' in resolved) return resolved
  return { commandLine: expansion.expanded, expanded: expansion.changed, segments: resolved.segments }
}

export interface RunPlan {
  name: string
  args: string[]
  /** Arguments whose `*` was quoted: names, not patterns */
  literals: string[]
  /** Pipe filter stages (grep/head/…), excluding a trailing `copy`/`less` */
  pipeStages: string[]
  /** True when the final pipe stage was `copy` (send to clipboard) */
  toClipboard: boolean
  /** True when the final pipe stage was `less`/`more` (page the output) */
  toPager: boolean
  /** Redirect target file, or null */
  redirectFile: string | null
  append: boolean
}

export function planRun(segment: string, ctx: { env: Record<string, string> }): RunPlan {
  const withEnv = expandEnv(segment, ctx.env)
  const { command: cmdLine, file: redirectFile, append } = splitOutputRedirect(withEnv)
  const { name, args, pipeStages } = parseCommandLine(cmdLine)

  const last = pipeStages.at(-1)
  const toClipboard = last === 'copy'
  const toPager = last === 'less' || last === 'more'
  return {
    name,
    args,
    literals: quotedGlobs(cmdLine),
    pipeStages: toClipboard || toPager ? pipeStages.slice(0, -1) : pipeStages,
    toClipboard,
    toPager,
    redirectFile,
    append
  }
}
