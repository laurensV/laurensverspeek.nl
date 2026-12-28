import type { TerminalCommand, TerminalContext } from '~/utils/terminal/types'
import { escapeHtml } from '~/utils/escapeHtml'
import { findPaths, grepFiles } from '~/utils/terminal/fileSearch'
import { expandFileArgs, nodeAt, pathCandidates, resolvePath } from '~/utils/terminal/filesystem'
import { applyFilter } from '~/utils/terminal/pipeline'

// The text tools as commands of their own: `grep solana projects`, `head x.md`.
// After a | the same names are filters over the captured lines (see pipeline).

export function createTextCommands(ctx: TerminalContext): Record<string, TerminalCommand> {
  const { push, out, muted, error } = ctx
  const paths = (partial: string) => pathCandidates(ctx.files.value, ctx.fsCwd.value, partial)
  const expand = (args: string[]) => expandFileArgs(ctx.files.value, ctx.fsCwd.value, args, ctx.isGlob)

  /** A filter that also reads files. `valueFlag` is one that is followed by a
   * number (`head -n 5`). */
  const overFiles = (name: string, valueFlag?: string) => (args: string[]) => {
    const flags: string[] = []
    const names: string[] = []
    for (let i = 0; i < args.length; i++) {
      const arg = args[i]!
      if (arg === valueFlag) flags.push(arg, args[++i] ?? '')
      else (arg.startsWith('-') ? flags : names).push(arg)
    }
    if (!names.length) return error(`${name}: which file? usage: ${name} <file>, or after a pipe: ls | ${name}`)
    const targets = expand(names)
    for (const target of targets) {
      const node = nodeAt(ctx.files.value, resolvePath(ctx.fsCwd.value, target))
      const isHome = resolvePath(ctx.fsCwd.value, target) === ''
      const shown = target.replace(/^\//, '')
      if (!node && !isHome) {
        error(`${name}: ${shown}: No such file or directory`)
        continue
      }
      if (isHome || node?.dir) {
        error(`${name}: ${shown || '~'}: Is a directory`)
        continue
      }
      const lines = node?.content ? node.content.split('\n').map((text) => ({ text })) : []
      const result = applyFilter(lines, [name, ...flags].join(' '), (text) => ({ text }))
      if ('error' in result) return error(result.error)
      if (name === 'wc') {
        out(`${result.lines[0]?.text ?? '0'} ${shown}`)
        continue
      }
      if (targets.length > 1) push('primary', `==> ${shown} <==`)
      result.lines.forEach((line) => out(line.text))
    }
  }

  const fileFilter = (name: string, usage: string, description: string, valueFlag?: string): TerminalCommand => ({
    category: 'files',
    usage,
    description,
    usesFiles: 'named',
    completesEveryArg: true,
    argCandidates: paths,
    exec: overFiles(name, valueFlag)
  })

  return {
    grep: {
      category: 'files',
      usage: 'grep [-nvcl] <pattern> [path…]',
      description: 'Search in files (everything here by default)',
      examples: ['grep solana', 'grep -n rebase blog', 'grep -l vue projects', 'help | grep game  (or filter any output)'],
      usesFiles: 'any',
      completesEveryArg: true,
      argCandidates: paths,
      exec: (args) => {
        // long options (--color) mean nothing here, and their letters aren't flags
        const flags = args.filter((arg) => /^-\w/.test(arg)).join('')
        const [pattern, ...targets] = args.filter((arg) => !arg.startsWith('-'))
        if (!pattern) return error('grep: usage: grep [-nvcl] <pattern> [path…]')
        const { hits, missing, searched } = grepFiles(
          ctx.files.value,
          ctx.fsCwd.value,
          pattern,
          targets.length ? expand(targets) : ['.'],
          flags.includes('v')
        )
        for (const name of missing) error(`grep: ${name}: No such file or directory`)
        const single = searched.length === 1 && targets.length === 1
        if (flags.includes('l')) return [...new Set(hits.map((hit) => hit.file))].forEach(out)
        if (flags.includes('c')) {
          for (const file of searched) {
            const count = hits.filter((hit) => hit.file === file).length
            if (single) out(String(count))
            else if (count) out(`${file}:${count}`)
          }
          return
        }
        for (const { file, line, text } of hits) {
          const where = [...(single ? [] : [file]), ...(flags.includes('n') ? [line] : [])].join(':')
          if (where) push('output', `<span class="term-accent">${escapeHtml(where)}</span>:${escapeHtml(text)}`, true)
          else out(text)
        }
        if (!hits.length && !missing.length && !ctx.isPiped()) muted(`(nothing matches '${pattern}')`)
      }
    },
    find: {
      category: 'files',
      usage: 'find [dir] [-name <pattern>] [-type f|d]',
      description: 'Find files by name, in all folders below',
      examples: ['find . -name "*.md"', 'find projects', 'find -type d'],
      usesFiles: 'any',
      completesEveryArg: true,
      argCandidates: paths,
      exec: (args) => {
        const starts: string[] = []
        let name: string | undefined
        let type: string | undefined
        for (let i = 0; i < args.length; i++) {
          const arg = args[i]!
          if (arg === '-name' || arg === '-iname') name = args[++i]
          else if (arg === '-type') type = args[++i]
          else if (arg.startsWith('-')) return error(`find: unknown option: ${arg} (try -name or -type)`)
          else starts.push(arg)
        }
        if (type !== undefined && type !== 'f' && type !== 'd') return error('find: -type is f (files) or d (folders)')
        let count = 0
        let failed = false
        for (const start of starts.length ? starts : ['.']) {
          const found = findPaths(ctx.files.value, ctx.fsCwd.value, start, { name, type })
          if (!found) {
            failed = true
            error(`find: ${start}: No such file or directory`)
            continue
          }
          count += found.length
          found.forEach(out)
        }
        if (!count && !failed && !ctx.isPiped()) muted('(nothing found)')
      }
    },
    head: fileFilter('head', 'head [-n N] <file…>', 'Show the start of a file', '-n'),
    wc: fileFilter('wc', 'wc [-lwc] <file…>', 'Count the lines, words or characters in a file'),
    sort: fileFilter('sort', 'sort [-nru] <file…>', 'Print the lines of a file in order'),
    uniq: fileFilter('uniq', 'uniq [-c] <file…>', 'Print a file without repeated lines')
  }
}
