// Pure helpers for the terminal's command line: environment expansion, alias
// resolution + pipe parsing, and the pipe filter stages. Kept free of Nuxt so
// they can be unit-tested directly (see tests/terminalPipeline.test.ts).

import { runJq } from '~/utils/terminal/jq'
import { BARE, quoteMask, tokenize } from '~/utils/terminal/quotes'

// [^<>] (not [^>]): a long run of bare '<' must not rescan the rest of the text
// from every one of them
export const stripHtml = (text: string) => text.replace(/<[^<>]+>/g, '')

/**
 * What a transcript line says as plain text. Only `html` lines carry markup:
 * their tags go and their entities are decoded. Any other line is literal, so
 * `echo "<b>"` keeps its tag on the way into a file, a filter or the clipboard.
 */
export const lineText = (line: { text: string, html?: boolean }): string =>
  line.html
    ? stripHtml(line.text)
        .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&')
    : line.text

/** Expand $VAR and ${VAR} from an environment map; unknown vars are left as-is. */
export const expandEnv = (text: string, env: Record<string, string>) =>
  text.replace(/\$\{(\w+)\}|\$(\w+)/g, (match, braced: string | undefined, bare: string | undefined) => {
    const key = braced ?? bare ?? ''
    return Object.hasOwn(env, key) ? env[key]! : match
  })

export interface ParsedCommandLine {
  name: string
  args: string[]
  pipeStages: string[]
}

/**
 * Split a trailing `> file` / `>> file` output redirect off a command line,
 * leaving the command (and any pipes) intact. The `>` must sit OUTSIDE quotes,
 * so `echo "a > b"` prints its literal string instead of writing a file.
 */
export function splitOutputRedirect(input: string): { command: string, file: string | null, append: boolean } {
  const mask = quoteMask(input)
  // the last unquoted '>' run wins
  let redirectAt = -1
  let append = false
  for (let i = 0; i < input.length; i++) {
    if (mask[i] === BARE && input[i] === '>' && input[i - 1] === ' ') {
      redirectAt = i
      append = input[i + 1] === '>'
    }
  }
  if (redirectAt === -1) return { command: input.trim(), file: null, append: false }
  const file = tokenize(input.slice(redirectAt + (append ? 2 : 1)))[0] ?? ''
  if (!file) return { command: input.trim(), file: null, append: false }
  return { command: input.slice(0, redirectAt).trim(), file, append }
}

/**
 * Split a command line on `|` pipe separators, but only OUTSIDE quotes — so
 * `echo "a | b"` stays one stage and prints its literal pipe (matching the
 * quote-aware `>` and chain-operator parsers).
 */
function splitPipes(input: string): string[] {
  const mask = quoteMask(input)
  const parts: string[] = []
  let start = 0
  for (let i = 0; i < input.length; i++) {
    if (mask[i] === BARE && input[i] === '|') {
      parts.push(input.slice(start, i))
      start = i + 1
    }
  }
  parts.push(input.slice(start))
  return parts
}

/**
 * Split a command line into command, dequoted args and (raw) pipe stages.
 * Assumes alias and env expansion already happened.
 */
export function parseCommandLine(input: string): ParsedCommandLine {
  const [commandPart = '', ...pipeStages] = splitPipes(input).map((part) => part.trim())
  const [name = '', ...args] = tokenize(commandPart)
  return { name, args, pipeStages }
}

/** What grep looks for: a case-insensitive regex, or the literal text when the
 * pattern isn't a valid one. */
export function grepMatcher(pattern: string): (text: string) => boolean {
  try {
    const re = new RegExp(pattern, 'i')
    return (text) => re.test(text)
  } catch {
    return (text) => text.toLowerCase().includes(pattern.toLowerCase())
  }
}

/**
 * Apply one pipe stage (grep/head/tail/wc/sort/uniq) to captured lines. Returns the new
 * line list, or an error string for an unknown/invalid stage. `createLine`
 * builds a fresh line (used by `wc`) so this stays generic over line shape.
 */
export function applyFilter<T extends { text: string, html?: boolean }>(
  input: T[],
  stage: string,
  createLine: (text: string) => T
): { lines: T[] } | { error: string } {
  const [name = '', ...rest] = tokenize(stage)
  switch (name) {
    case 'grep': {
      // flags may be combined (-vn); everything else is the pattern
      const flags = rest.filter((token) => token.startsWith('-')).join('')
      const invert = flags.includes('v')
      const number = flags.includes('n')
      const countOnly = flags.includes('c')
      const pattern = rest.filter((token) => !token.startsWith('-')).join(' ')
      if (!pattern) return { error: 'grep: missing pattern' }
      const matches = grepMatcher(pattern)
      const kept: { line: T, n: number }[] = []
      input.forEach((line, i) => {
        if (matches(lineText(line)) !== invert) kept.push({ line, n: i + 1 })
      })
      if (countOnly) return { lines: [createLine(String(kept.length))] }
      if (number) return { lines: kept.map(({ line, n }) => createLine(`${n}:${lineText(line)}`)) }
      return { lines: kept.map(({ line }) => line) }
    }
    case 'head':
    case 'tail': {
      // accept `-n N`, the short `-N`, the combined `-nN`, or a bare `N`
      const token = rest[0] === '-n' ? rest[1] : rest[0]
      const n = Number((token ?? '10').replace(/^-/, '').replace(/^n/, ''))
      const count = Number.isFinite(n) && n >= 0 ? n : 10
      // count 0 means none; guard tail's slice(-0) which would keep everything
      if (count === 0) return { lines: [] }
      return { lines: name === 'head' ? input.slice(0, count) : input.slice(-count) }
    }
    case 'wc': {
      // lines by default (-l), -w counts words, -c characters
      const flags = rest.filter((token) => token.startsWith('-')).join('')
      const texts = input.map(lineText)
      if (flags.includes('w')) {
        return { lines: [createLine(String(texts.reduce((n, text) => n + text.split(/\s+/).filter(Boolean).length, 0)))] }
      }
      if (flags.includes('c')) {
        return { lines: [createLine(String(texts.reduce((n, text) => n + text.length + 1, 0)))] }
      }
      return { lines: [createLine(String(input.length))] }
    }
    case 'sort': {
      // -n by leading number, -r reverse, -u drop duplicates (keeping original
      // line formatting); flags may be combined (-rn)
      const flags = rest.filter((token) => token.startsWith('-')).join('')
      const reverse = flags.includes('r')
      const unique = flags.includes('u')
      const numeric = flags.includes('n')
      const leadingNumber = (text: string) => Number.parseFloat(text) || 0
      let sorted = [...input].sort((a, b) =>
        (numeric ? leadingNumber(lineText(a)) - leadingNumber(lineText(b)) : 0)
        || lineText(a).localeCompare(lineText(b)))
      if (reverse) sorted.reverse()
      if (unique) {
        const seen = new Set<string>()
        sorted = sorted.filter((line) => {
          const key = lineText(line)
          if (seen.has(key)) return false
          seen.add(key)
          return true
        })
      }
      return { lines: sorted }
    }
    case 'uniq': {
      // collapse ADJACENT duplicates; -c prefixes each with its run length
      const count = rest.includes('-c')
      const out: T[] = []
      let prevKey: string | null = null
      let run = 0
      let firstOfRun: T | null = null
      const flush = () => {
        if (firstOfRun === null) return
        out.push(count ? createLine(`${String(run).padStart(4)} ${lineText(firstOfRun)}`) : firstOfRun)
      }
      for (const line of input) {
        const key = lineText(line)
        if (key === prevKey) {
          run++
        } else {
          flush()
          prevKey = key
          run = 1
          firstOfRun = line
        }
      }
      flush()
      return { lines: out }
    }
    case 'jq': {
      // join the whole captured stream back into one JSON document, then query
      const filter = rest.join(' ') || '.'
      const json = input.map((line) => lineText(line)).join('\n')
      const result = runJq(filter, json)
      if (!result.ok) return { error: result.error }
      return { lines: result.lines.map(createLine) }
    }
    default:
      return { error: `lvsh: unknown filter: ${name} (pipes support grep, head, tail, wc, sort, uniq, jq)` }
  }
}
