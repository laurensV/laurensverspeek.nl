import type { Filesystem } from '~/utils/terminal/filesystem'
import { matchesSegment, nodeAt, resolvePath } from '~/utils/terminal/filesystem'
import { grepMatcher } from '~/utils/terminal/pipeline'

// Looking through the home filesystem: what `grep` and `find` do, without the
// terminal around it. Pure, tested in tests/fileSearch.test.ts.

/** A path in the filesystem, with the way the visitor would write it. */
interface ShownPath { path: string, shown: string }

/** Everything at or under `arg`, shown relative to how `arg` was typed (like
 * find: `find blog` prints blog/x.md, `find .` prints ./blog/x.md). */
function walk(files: Filesystem, cwd: string, arg: string): ShownPath[] | null {
  const root = resolvePath(cwd, arg)
  const node = nodeAt(files, root)
  if (root !== '' && !node) return null
  const label = arg.replace(/(?<=.)\/+$/, '')
  if (node && !node.dir) return [{ path: root, shown: label }]
  const prefix = root ? `${root}/` : ''
  const base = label === '/' ? '/' : `${label}/`
  return [
    { path: root, shown: label },
    ...Object.keys(files)
      .filter((path) => path.startsWith(prefix) && path !== root)
      .sort()
      .map((path) => ({ path, shown: `${base}${path.slice(prefix.length)}` }))
  ]
}

export interface FindOptions { name?: string | undefined, type?: 'f' | 'd' | undefined }

/** The paths `find` prints, or null when the starting point doesn't exist. */
export function findPaths(files: Filesystem, cwd: string, start: string, { name, type }: FindOptions = {}): string[] | null {
  const pattern = name?.toLowerCase()
  return walk(files, cwd, start)
    ?.filter(({ path }) => {
      const isDir = path === '' || nodeAt(files, path)?.dir === true
      if (type && (type === 'd') !== isDir) return false
      return pattern === undefined || matchesSegment((path.split('/').pop() ?? '').toLowerCase(), pattern)
    })
    .map(({ shown }) => shown) ?? null
}

export interface GrepHit { file: string, line: number, text: string }

/** Every line in `targets` (files, or directories with all that is in them)
 * that matches, plus the targets that don't exist. */
export function grepFiles(
  files: Filesystem,
  cwd: string,
  pattern: string,
  targets: string[],
  invert = false
): { hits: GrepHit[], missing: string[], searched: string[] } {
  const matches = grepMatcher(pattern)
  const hits: GrepHit[] = []
  const missing: string[] = []
  const searched: string[] = []
  for (const target of targets) {
    const found = walk(files, cwd, target)
    if (!found) {
      missing.push(target)
      continue
    }
    for (const { path, shown } of found) {
      const node = nodeAt(files, path)
      if (!node || node.dir) continue
      const file = shown.replace(/^\.\//, '')
      searched.push(file)
      if (!node.content) continue
      node.content.split('\n').forEach((text, i) => {
        if (matches(text) !== invert) hits.push({ file, line: i + 1, text })
      })
    }
  }
  return { hits, missing, searched }
}
