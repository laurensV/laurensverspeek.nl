import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openTerminal, pressTerminalKey, run } from './helpers'

// How the shell itself behaves: quoting, pipes, redirects, scripts, panes and
// what happens when things are closed or interrupted halfway.

const output = (page: Page) => page.locator('.terminal-output').first()
const lastLines = (page: Page, n: number) =>
  output(page).locator('.terminal-line').allInnerTexts().then((all) => all.slice(-n))

test.beforeEach(async ({ page }) => {
  await openTerminal(page)
})

test('quotes group words and vanish; a quoted > is text', async ({ page }) => {
  await run(page, 'echo "a > b"')
  await expect.poll(() => lastLines(page, 1)).toEqual(['a > b'])
  await run(page, `echo 'echo from a script' > "my script.sh"`)
  await run(page, 'sh "my script.sh"')
  await expect.poll(() => lastLines(page, 1)).toEqual(['from a script'])
  await run(page, 'help | grep "figlet <text>" | wc')
  await expect.poll(() => lastLines(page, 1)).toEqual(['1'])
})

test('plain text keeps its tags on the way into a file', async ({ page }) => {
  await run(page, 'echo "<b>bold</b>" > t.html')
  await run(page, 'cat t.html')
  await expect.poll(() => lastLines(page, 1)).toEqual(['<b>bold</b>'])
})

test('errors stay on screen and never overwrite the redirect target', async ({ page }) => {
  await run(page, 'echo precious > notes.txt')
  await run(page, 'cat nope.txt > notes.txt')
  await expect(output(page)).toContainText('cat: nope.txt: No such file')
  await run(page, 'cat notes.txt')
  await expect.poll(() => lastLines(page, 1)).toEqual(['precious'])
})

test('a pipe inside a script does not break the redirect around it', async ({ page }) => {
  for (const line of ['echo A', 'echo B | grep B', 'echo C']) await run(page, `echo '${line}' >> t.sh`)
  await run(page, 'sh t.sh > o.txt')
  await run(page, 'cat o.txt')
  await expect.poll(() => lastLines(page, 4)).toEqual([expect.stringContaining('cat o.txt'), 'A', 'B', 'C'])
})

test('!! repeats a whole chain, and an alias can hold one', async ({ page }) => {
  await run(page, 'echo one && echo two')
  await run(page, '!!')
  await expect.poll(() => lastLines(page, 3)).toEqual(['echo one && echo two', 'one', 'two'])
  await run(page, `alias x='echo b; echo a | grep a'`)
  await run(page, 'x')
  await expect.poll(() => lastLines(page, 2)).toEqual(['b', 'a'])
})

test('names every object inherits are not commands, files or variables', async ({ page }) => {
  await run(page, 'constructor')
  await expect(output(page)).toContainText('command not found: constructor')
  await run(page, 'cat constructor')
  await expect(output(page)).toContainText('cat: constructor: No such file')
  await run(page, 'echo $constructor')
  await expect.poll(() => lastLines(page, 1)).toEqual(['$constructor'])
})

test('wget saves without -O, and curl | jq reads the real resume.json', async ({ page }) => {
  await page.route('https://example.test/data.txt', (route) =>
    route.fulfill({ body: 'hello', contentType: 'text/plain', headers: { 'access-control-allow-origin': '*' } }))
  await run(page, 'wget https://example.test/data.txt')
  await expect(output(page)).toContainText(`'data.txt' saved [5]`)
  await run(page, 'cat data.txt')
  await expect.poll(() => lastLines(page, 1)).toEqual(['hello'])
  await run(page, 'curl -s https://laurensverspeek.nl/resume.json | jq .basics.name')
  await expect.poll(() => lastLines(page, 1)).toEqual(['"Laurens Verspeek"'])
})

test('ping hands every line to its pipe', async ({ page }) => {
  await run(page, 'ping foo | grep icmp_seq=3')
  await expect.poll(() => lastLines(page, 1)).toEqual([expect.stringContaining('icmp_seq=3')])
})

test('slow output lands in the pane it was asked in', async ({ page }) => {
  await page.route('https://slow.test/', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 800))
    await route.fulfill({ body: 'finally', contentType: 'text/plain', headers: { 'access-control-allow-origin': '*' } })
  })
  await run(page, 'tmux')
  await expect(page.locator('.terminal-pane')).toHaveCount(2)
  await page.locator('#terminal-input-1').fill('curl https://slow.test/')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Control+b')
  await page.keyboard.press('o')
  await expect(page.locator('#terminal-input')).toBeFocused()
  await expect(page.locator('.terminal-output').nth(1)).toContainText('finally')
  await expect(output(page)).not.toContainText('finally')
})

test('reopening focuses the pane that was active', async ({ page }) => {
  await run(page, 'tmux')
  await expect(page.locator('#terminal-input-1')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator('.terminal-window')).toHaveCount(0)
  await pressTerminalKey(page)
  await expect(page.locator('#terminal-input-1')).toBeFocused()
})

test('Escape and typing still work after selecting output', async ({ page }) => {
  await run(page, 'echo select-me')
  await output(page).getByText('select-me').last().dblclick()
  await page.keyboard.type('pwd')
  await expect(page.locator('#terminal-input')).toHaveValue('pwd')
  await output(page).getByText('select-me').last().dblclick()
  await page.keyboard.press('Escape')
  await expect(page.locator('.terminal-window')).toHaveCount(0)
})

test('ctrl+c in nano cancels the exit prompt and keeps the text', async ({ page }) => {
  await run(page, 'nano a.txt')
  await expect(page.locator('.game-frame')).toContainText('GNU nano-ish')
  await page.keyboard.type('precious')
  await page.keyboard.press('Control+x')
  await page.keyboard.press('Control+c')
  await expect(page.locator('.game-frame')).toContainText('precious')
})

test('a game that was still loading does not start in a closed terminal', async ({ page }) => {
  await run(page, 'reducemotion on') // settle the first command before the race
  await page.fill('#terminal-input', 'tetris')
  await page.evaluate(() => {
    const input = document.querySelector('#terminal-input')!
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  })
  await expect(page.locator('.terminal-window')).toHaveCount(0)
  await page.waitForTimeout(500)
  await pressTerminalKey(page)
  await expect(page.locator('.game-frame')).toHaveCount(0)
})

test('mkdir, touch, ls and cat take more than one name', async ({ page }) => {
  await openTerminal(page)
  await run(page, 'mkdir one two')
  await run(page, 'touch one/a.txt two/b.txt')
  await run(page, 'echo first > f1 && echo second > f2')
  await run(page, 'clear')
  await run(page, 'ls one two')
  const out = page.locator('.terminal-output')
  await expect(out).toContainText('one:')
  await expect(out).toContainText('a.txt')
  await expect(out).toContainText('two:')
  await expect(out).toContainText('b.txt')
  await run(page, 'cat f1 f2')
  await expect(out).toContainText('first')
  await expect(out).toContainText('second')
})

test('a quoted star is a name, not every file', async ({ page }) => {
  await openTerminal(page)
  await run(page, 'touch keep.txt')
  await run(page, 'rm "*.txt"')
  await expect(page.locator('.terminal-output')).toContainText("cannot remove '*.txt'")
  await run(page, 'clear')
  await run(page, 'ls *.txt')
  await expect(page.locator('.terminal-output')).toContainText('keep.txt')
})

test.describe('hero card', () => {
  test('fast typing on the card arrives complete', async ({ page }) => {
    await page.goto('/')
    await page.waitForLoadState('networkidle')
    await page.locator('.hero-terminal').focus()
    await page.keyboard.type('neofetch', { delay: 5 })
    await expect(page.locator('#terminal-input')).toHaveValue('neofetch')
  })
})

test('grep, find and head read files without a pipe in front', async ({ page }) => {
  await run(page, 'grep -l "interactive rebase" blog')
  await expect.poll(() => lastLines(page, 1)).toEqual(['blog/git-merge-vs-rebase.md'])
  await run(page, 'find blog -name "git*"')
  await expect.poll(() => lastLines(page, 1)).toEqual(['blog/git-merge-vs-rebase.md'])
  await run(page, 'echo two > n.txt && echo one >> n.txt && sort n.txt')
  await expect.poll(() => lastLines(page, 2)).toEqual(['one', 'two'])
  await run(page, 'head -n 1 n.txt')
  await expect.poll(() => lastLines(page, 1)).toEqual(['two'])
  await run(page, 'wc n.txt nope.txt')
  await expect.poll(() => lastLines(page, 2)).toEqual(['2 n.txt', 'wc: nope.txt: No such file or directory'])
  await run(page, 'grep zzzz n.txt | wc')
  await expect.poll(() => lastLines(page, 1)).toEqual(['0'])
})

test('the first things a developer tries have an answer', async ({ page }) => {
  await run(page, 'skills | grep Frontend')
  await expect.poll(() => lastLines(page, 1)).toEqual([expect.stringContaining('Vue')])
  await run(page, 'docker ps')
  await expect(output(page)).toContainText('nosana')
  for (const command of ['hire', 'npm install', 'python']) await run(page, command)
  await expect(output(page)).toContainText('read my CV')
  await expect(output(page)).not.toContainText('command not found')
})
