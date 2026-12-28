import { describe, it, expect } from 'vitest'
import { findPaths, grepFiles } from '~/utils/terminal/fileSearch'
import type { Filesystem } from '~/utils/terminal/filesystem'

const file = (content: string) => ({ dir: false, content })
const dir = { dir: true, content: '' }

const files: Filesystem = {
  'readme.md': file('hello\nI like Solana'),
  'blog': dir,
  'blog/one.md': file('# one\nrebase and merge\nREBASE again'),
  'blog/old': dir,
  'blog/old/two.txt': file('nothing here'),
  'blogroll.md': file('rebase')
}

describe('findPaths', () => {
  it('lists everything below the start, written the way the start was', () => {
    expect(findPaths(files, '', 'blog')).toEqual(['blog', 'blog/old', 'blog/old/two.txt', 'blog/one.md'])
    expect(findPaths(files, 'blog', '.')).toEqual(['.', './old', './old/two.txt', './one.md'])
    expect(findPaths(files, 'blog', '/')?.[1]).toBe('/blog')
  })

  it('filters on name and type, at any depth', () => {
    expect(findPaths(files, '', '.', { name: '*.md' })).toEqual(['./blog/one.md', './blogroll.md', './readme.md'])
    expect(findPaths(files, '', '.', { name: 'README*' })).toEqual(['./readme.md'])
    expect(findPaths(files, '', '.', { type: 'd' })).toEqual(['.', './blog', './blog/old'])
    expect(findPaths(files, '', 'blog', { type: 'f', name: '*o*' })).toEqual(['blog/old/two.txt', 'blog/one.md'])
  })

  it('knows a start that is a file from one that is not there', () => {
    expect(findPaths(files, '', 'readme.md')).toEqual(['readme.md'])
    expect(findPaths(files, '', 'nope')).toBeNull()
    expect(findPaths(files, '', 'constructor')).toBeNull()
  })
})

describe('grepFiles', () => {
  it('searches a folder with everything in it, and not its neighbours', () => {
    const { hits } = grepFiles(files, '', 'rebase', ['blog'])
    expect(hits).toEqual([
      { file: 'blog/one.md', line: 2, text: 'rebase and merge' },
      { file: 'blog/one.md', line: 3, text: 'REBASE again' }
    ])
  })

  it('drops the ./ when it searches here', () => {
    expect(grepFiles(files, '', 'solana', ['.']).hits.map((hit) => hit.file)).toEqual(['readme.md'])
  })

  it('reports what is not there and still searches the rest', () => {
    const { hits, missing } = grepFiles(files, 'blog', 'one', ['nope', 'one.md'])
    expect(missing).toEqual(['nope'])
    expect(hits).toHaveLength(1)
  })

  it('inverts, and takes a broken pattern literally', () => {
    expect(grepFiles(files, '', 'hello', ['readme.md'], true).hits.map((hit) => hit.line)).toEqual([2])
    expect(grepFiles(files, '', '(', ['.']).hits).toEqual([])
  })
})
