import { describe, it, expect } from 'vitest'
import { planLine, planRun } from '../app/utils/terminal/planRun'

const base = { env: {} }
const shell = { aliases: {}, history: ['ls', 'git log'] }

describe('planRun', () => {
  it('parses a plain command', () => {
    const plan = planRun('echo hi', base)
    expect(plan).toMatchObject({ name: 'echo', args: ['hi'], pipeStages: [], toClipboard: false, redirectFile: null })
  })

  it('expands env vars', () => {
    expect(planRun('github $USER', { env: { USER: 'lv' } })).toMatchObject({ name: 'github', args: ['lv'] })
    expect(planRun('echo $constructor', base).args).toEqual(['$constructor'])
  })

  it('takes a quoted file name with spaces as the redirect target', () => {
    expect(planRun('echo "a > b" > "my file.txt"', base)).toMatchObject({ args: ['a > b'], redirectFile: 'my file.txt' })
  })

  it('splits pipe stages and detects a trailing copy sink', () => {
    const plan = planRun('help | grep blog | copy', base)
    expect(plan.name).toBe('help')
    expect(plan.pipeStages).toEqual(['grep blog'])
    expect(plan.toClipboard).toBe(true)
  })

  it('routes a trailing | less / | more to the pager', () => {
    const lessPlan = planRun('help | grep blog | less', base)
    expect(lessPlan.pipeStages).toEqual(['grep blog'])
    expect(lessPlan.toPager).toBe(true)
    expect(lessPlan.toClipboard).toBe(false)
    expect(planRun('help | more', base)).toMatchObject({ toPager: true })
  })

  it('captures output redirection', () => {
    const plan = planRun('echo hi > a.txt', base)
    expect(plan).toMatchObject({ redirectFile: 'a.txt', append: false })
    expect(planRun('echo hi >> a.txt', base)).toMatchObject({ append: true })
  })

})

describe('planLine', () => {
  const segments = (input: string, ctx: Partial<typeof shell> & { aliases?: Record<string, string> } = {}) => {
    const plan = planLine(input, { ...shell, ...ctx })
    if ('error' in plan) throw new Error(plan.error)
    return plan.segments
  }

  it('applies history expansion and flags the echo', () => {
    expect(planLine('!!', shell)).toEqual({ commandLine: 'git log', expanded: true, segments: [{ cmd: 'git log', op: null }] })
  })

  it('bubbles a history-expansion error', () => {
    expect(planLine('!nope', shell)).toEqual({ error: 'lvsh: !nope: event not found' })
  })

  it('repeats a whole chain with !!', () => {
    expect(segments('!!', { history: ['echo one && echo two'] })).toEqual([
      { cmd: 'echo one', op: '&&' }, { cmd: 'echo two', op: null }
    ])
  })

  it('expands aliases that hold pipes, chains and quotes', () => {
    expect(segments('p | head 2', { aliases: { p: 'projects | grep vue' } })).toEqual([{ cmd: 'projects | grep vue | head 2', op: null }])
    expect(segments('X', { aliases: { x: 'pwd; ls' } })).toEqual([{ cmd: 'pwd', op: ';' }, { cmd: 'ls', op: null }])
  })

  it('expands an alias once, and only in command position', () => {
    expect(segments('ls; echo ls', { aliases: { ls: 'ls -l' } })).toEqual([{ cmd: 'ls -l', op: ';' }, { cmd: 'echo ls', op: null }])
    expect(segments('constructor')).toEqual([{ cmd: 'constructor', op: null }])
  })
})
