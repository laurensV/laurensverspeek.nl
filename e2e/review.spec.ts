import { spawn } from 'node:child_process'
import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { bootDesktop, openPalette, openTerminal, pressTerminalKey, run } from './helpers'

// Everyday use in ways that once went wrong: reloads, blocked storage, turned
// tablets, files that change under your hands, clicks where a drag was expected.

const icon = (page: Page, name: string) =>
  page.locator('.lvos-icon').filter({ has: page.locator('.lvos-icon-label', { hasText: new RegExp(`^${name}$`) }) })

/** The readme that opens at boot lies over some of the icons. */
const closeReadme = async (page: Page) => {
  await page.locator('[data-win="readme"]').getByRole('button', { name: /^Close/ }).click()
  await expect(page.locator('[data-win="readme"]')).toHaveCount(0)
}

/** Boot lvOS after running some shell commands. */
const bootWith = async (page: Page, commands: string[]) => {
  await openTerminal(page)
  for (const command of commands) await run(page, command)
  await run(page, 'desktop')
  await page.locator('.lvos').waitFor({ timeout: 16000 })
  await closeReadme(page)
}

test('project images show on a direct load, and again after a reload', async ({ page }) => {
  await page.goto('/projects/nosana')
  await expect(page.locator('.detail-thumb img')).toBeVisible()
  await page.reload()
  await expect(page.locator('.detail-thumb img')).toBeVisible()
  await page.goto('/projects')
  await page.reload()
  await expect(page.locator('.thumb-default').first()).not.toHaveClass(/is-loading/)
})

test('a project with a video preview shows its picture on the detail page', async ({ page }) => {
  await page.goto('/projects/self-coding-website')
  await expect(page.locator('.detail-thumb img')).toBeVisible()
})

test('the lightbox takes the focus, closes on Escape and gives the focus back', async ({ page }) => {
  await page.goto('/projects/nosana')
  await expect(page.locator('.detail-thumb img')).toBeVisible()
  await expect(async () => {
    await page.locator('.detail-thumb').click()
    await expect(page.locator('.lightbox-close')).toBeFocused({ timeout: 1000 })
  }).toPass()
  await page.keyboard.press('Tab')
  await expect(page.locator('.lightbox-close')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator('.lightbox')).toHaveCount(0)
  await expect(page.locator('.detail-thumb')).toBeFocused()
})

test('the site works with storage blocked', async ({ page }) => {
  await page.addInitScript(() => {
    for (const name of ['localStorage', 'sessionStorage']) {
      Object.defineProperty(window, name, {
        configurable: true,
        get() { throw new DOMException('denied', 'SecurityError') }
      })
    }
  })
  await openTerminal(page)
  await run(page, 'echo still here')
  await expect(page.locator('.terminal-output')).toContainText('still here')
  await page.goto('/blog')
  await expect(page.locator('.blog-entry').first()).toBeVisible()
})

test('the mobile menu lets go of the page after Back and when the window gets wide', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  const locked = () => page.evaluate(() => document.body.style.position)
  await page.goto('/about')
  await page.goto('/projects')
  const open = async () => {
    await expect(async () => {
      if (!await page.locator('.mobile-menu').isVisible()) await page.locator('.nav-toggle').click()
      await expect(page.locator('.mobile-menu')).toBeVisible({ timeout: 1000 })
    }).toPass()
    expect(await locked()).toBe('fixed')
  }
  await open()
  await page.setViewportSize({ width: 1200, height: 800 })
  await expect.poll(locked).toBe('')
  await expect(page.locator('.mobile-menu')).toHaveCount(0)

  await page.setViewportSize({ width: 390, height: 800 })
  await open()
  await page.locator('.mobile-link', { hasText: 'blog' }).click()
  await page.waitForURL('**/blog')
  // it fades out first, and is no longer the open menu while it does
  await expect(page.locator('.mobile-menu')).toHaveCount(0)
  await open()
  await page.goBack()
  await page.waitForURL('**/projects')
  await expect(page.locator('.mobile-menu')).toHaveCount(0)
  expect(await locked()).toBe('')
})

test('the palette starts at the best match and gives the focus back', async ({ page }) => {
  await page.goto('/about')
  await page.locator('.nav-brand').focus()
  await openPalette(page)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await page.locator('.palette-input').fill('home')
  await expect(page.locator('.palette-item').first()).toHaveClass(/is-active/)
  // a click on plain text takes the focus away from the input
  await page.locator('.palette-footer').click()
  await page.keyboard.press('Escape')
  await expect(page.locator('.palette-window')).toHaveCount(0)
  await expect(page.locator('.nav-brand')).toBeFocused()
})

test('arrow down goes to the project below, not to the last one', async ({ page }) => {
  await page.goto('/projects')
  const thumbs = page.locator('.project-thumb')
  await thumbs.first().focus()
  await expect(async () => {
    await thumbs.first().focus()
    await page.keyboard.press('ArrowDown')
    await expect(thumbs.nth(3)).toBeFocused({ timeout: 500 })
  }).toPass()
})

test('a cache buster in the url is no trip to the past', async ({ page }) => {
  await page.goto('/about?v=1')
  await pressTerminalKey(page)
  await expect(page.locator('#__tm_bar')).toHaveCount(0)
  await expect(page).toHaveURL(/\/about/)
})

test('a click on the titlebar moves nothing, and a double click maximizes', async ({ page }) => {
  await bootDesktop(page)
  const win = page.locator('.lvos-window').first()
  const bar = win.locator('.lvos-window-titlebar')
  await bar.dblclick({ position: { x: 60, y: 8 } })
  await expect(win).toHaveClass(/is-maximized/)
  await bar.click({ position: { x: 60, y: 8 } })
  await expect(win).toHaveClass(/is-maximized/)
  await bar.dblclick({ position: { x: 60, y: 8 } })
  await expect(win).not.toHaveClass(/is-maximized/)
})

test('windows come along when the screen gets smaller', async ({ page }) => {
  await bootDesktop(page)
  const bar = page.locator('.lvos-window-titlebar').first()
  const box = (await bar.boundingBox())!
  await page.mouse.move(box.x + 60, box.y + 10)
  await page.mouse.down()
  await page.mouse.move(1000, 500, { steps: 5 })
  await page.mouse.up()
  await page.setViewportSize({ width: 600, height: 400 })
  await expect.poll(async () => {
    const now = (await bar.boundingBox())!
    return now.x < 560 && now.y < 370
  }).toBe(true)
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 700 }, hasTouch: true, isMobile: true })

  test('the taskbar shows the open windows', async ({ page }) => {
    await bootDesktop(page)
    const task = page.locator('.lvos-task').first()
    await expect(task).toBeVisible()
    const strip = (await page.locator('.lvos-tasks').boundingBox())!
    expect(strip.width).toBeGreaterThan(60)
    const clock = (await page.locator('.lvos-clock').boundingBox())!
    expect(clock.x + clock.width).toBeLessThanOrEqual(375)
    // tile and fullscreen moved behind the ⋯
    await expect(page.locator('.lvos-tile')).toBeHidden()
    await page.locator('.lvos-tray-toggle').tap()
    await expect(page.locator('.lvos-tile')).toBeVisible()
  })

  test('vim can be typed in, saved and left without an Escape key', async ({ page }) => {
    await bootDesktop(page)
    await closeReadme(page)
    await icon(page, 'vim').tap()
    const vim = page.locator('.vim')
    await vim.locator('.vim-buffer').tap()
    await expect(vim.locator('.vim-mode')).toContainText(/insert/i)
    await page.keyboard.type('from a phone ')
    await vim.locator('.vim-touch button', { hasText: ':w' }).tap()
    await expect(vim.locator('.vim-hint')).toContainText('written')
    await vim.locator('.vim-touch button', { hasText: ':q' }).tap()
    await expect(vim).toHaveCount(0)
  })
})

test('Delete in the files app hits the picked file, also when the list has changed', async ({ page }) => {
  await bootWith(page, ['mkdir box', 'touch box/b.txt box/c.txt'])
  await icon(page, 'files').click()
  const files = page.locator('.files')
  await files.locator('.files-file', { hasText: 'box/' }).click()
  // the first row, b.txt, is picked already
  await files.locator('.files-file', { hasText: 'c.txt' }).click({ modifiers: ['Control'] })
  // another tab adds a file in front of them
  await page.evaluate(() => {
    const key = 'lv-terminal-fs'
    const fs = JSON.parse(localStorage.getItem(key) ?? '{}') as Record<string, unknown>
    fs['box/a.txt'] = { dir: false, content: 'new' }
    const newValue = JSON.stringify(fs)
    localStorage.setItem(key, newValue)
    window.dispatchEvent(new StorageEvent('storage', { key, newValue }))
  })
  await expect(files.locator('.files-file', { hasText: 'a.txt' })).toBeVisible()
  await page.keyboard.press('Delete')
  await expect(files.locator('.files-file', { hasText: 'c.txt' })).toHaveCount(0)
  await expect(files.locator('.files-file', { hasText: 'b.txt' })).toHaveCount(0)
  await expect(files.locator('.files-file', { hasText: 'a.txt' })).toBeVisible()
})

test('a file can be dropped on a folder', async ({ page }) => {
  await bootWith(page, ['mkdir aaa', 'touch loose.txt'])
  await icon(page, 'files').click()
  const files = page.locator('.files')
  await files.locator('.files-file', { hasText: 'loose.txt' }).waitFor()
  // only a cancelled dragover lets the browser drop there
  const allowed = await files.locator('.files-file', { hasText: 'aaa/' }).evaluate((row) =>
    !row.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true })))
  expect(allowed).toBe(true)
})

test('the bin does not overwrite, and does not lose, a file that exists again', async ({ page }) => {
  await bootWith(page, ['echo old > twice.txt', 'rm twice.txt', 'echo new > twice.txt'])
  await icon(page, 'recycle bin').click()
  const trash = page.locator('.trash')
  await trash.locator('.trash-restore').click()
  await expect(trash.locator('.trash-blocked')).toContainText('twice.txt')
  await expect(trash.locator('.trash-row', { hasText: 'twice.txt' })).toBeVisible()
})

test('a restored site file is still there after a reload', async ({ page }) => {
  await bootWith(page, ['rm -r about'])
  await icon(page, 'recycle bin').click()
  await page.locator('.trash-restore').click()
  await expect(page.locator('.trash')).toContainText('the bin is empty')
  await openTerminal(page)
  await run(page, 'ls about')
  await expect(page.locator('.terminal-output')).toContainText('bio.md')
})

test('vim keeps what was typed when another file is opened', async ({ page }) => {
  await bootWith(page, ['echo one > one.txt', 'echo two > two.txt'])
  await icon(page, 'files').click()
  const files = page.locator('.files')
  const editFile = async (name: string) => {
    await files.locator('.files-file', { hasText: name }).click({ button: 'right' })
    await files.locator('.files-menu button', { hasText: 'edit in vim' }).click()
  }
  await editFile('one.txt')
  const buffer = page.locator('.vim-buffer')
  await expect(buffer).toHaveValue('one')
  await buffer.focus()
  await page.keyboard.press('i')
  await page.keyboard.type('unsaved ')
  const typed = await buffer.inputValue()
  await editFile('two.txt')
  await expect(buffer).toHaveValue('two')
  await editFile('one.txt')
  await expect(buffer).toHaveValue(typed)
})

test('vim keeps unsaved text when its window is closed, and :q! throws it away', async ({ page }) => {
  await bootWith(page, ['echo saved > notes.txt'])
  const buffer = page.locator('.vim-buffer')
  const kept = page.locator('.lvos-toast', { hasText: 'Unsaved text kept' })
  await icon(page, 'vim').click()
  await expect(buffer).toHaveValue('saved')
  // nothing typed: nothing to say
  await page.locator('[data-win="vim"]').getByRole('button', { name: /^Close/ }).click()
  await expect(buffer).toHaveCount(0)
  await expect(kept).toHaveCount(0)

  await icon(page, 'vim').click()
  await buffer.focus()
  await page.keyboard.press('i')
  await page.keyboard.type('unsaved ')
  const typed = await buffer.inputValue()
  await page.locator('[data-win="vim"]').getByRole('button', { name: /^Close/ }).click()
  await expect(buffer).toHaveCount(0)
  await expect(kept).toContainText('notes.txt')

  await icon(page, 'vim').click()
  await expect(buffer).toHaveValue(typed)
  await expect(page.locator('.vim-hint')).toContainText('unsaved changes')
  await buffer.focus()
  await page.keyboard.type(':q!')
  await page.keyboard.press('Enter')
  await expect(buffer).toHaveCount(0)
  await icon(page, 'vim').click()
  await expect(buffer).toHaveValue('saved')
})

test.describe('without a service worker', () => {
  // it would answer in place of the route below
  test.use({ serviceWorkers: 'block' })

  test('system update can be closed when it never gets an answer', async ({ page }) => {
    await bootDesktop(page)
    await page.route('**/git-log.json', () => { /* no answer, ever */ })
    await page.locator('.lvos-start').click()
    await page.locator('.lvos-start-menu button', { hasText: 'system update' }).click()
    const update = page.locator('.update')
    await update.waitFor()
    await update.locator('.update-btn').click()
    await expect(update).toHaveCount(0)
  })
})

// Chromium quits when a worker is stopped by force while it is still storing what
// the first visit loaded: wait until the number of kept files stands still
const workerIsDone = async (page: Page) => {
  let files = -1
  await expect.poll(async () => {
    const before = files
    files = await page.evaluate(async () => (await (await caches.open('assets')).keys()).length)
    return files > 0 && files === before
  }, { intervals: [500] }).toBe(true)
}

const stopWorker = async (page: Page) => {
  await workerIsDone(page)
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('ServiceWorker.enable')
  await cdp.send('ServiceWorker.stopAllWorkers')
}

test('the time machine keeps its state when the worker was stopped', async ({ page, context }) => {
  await page.goto('/')
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, { timeout: 20000 })
  // the state of a trip, as the worker keeps it between two of its lives
  await page.evaluate(async () => {
    const cache = await caches.open('tm-state')
    await cache.put('https://time-machine.local/state', new Response(JSON.stringify({ sha: 'abcdef1234567', date: '2025-01-01' })))
  })
  await context.route('https://cdn.jsdelivr.net/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/plain', headers: { 'access-control-allow-origin': '*' }, body: '<html><body>the old site</body></html>' }))
  await stopWorker(page)
  await page.goto('/about')
  await expect(page.locator('body')).toContainText('the old site')
  await expect(page.locator('#__tm_bar')).toBeVisible()
  await page.locator('.__tm_link').click()
  await expect(page.locator('.hero-name')).toBeVisible()
})

test('a stopped worker still answers offline, also for a filtered list', async ({ page }) => {
  // setOffline does not cut what a service worker fetches: use a server of our
  // own that can really go away
  const port = 4174 + 2 * test.info().parallelIndex
  const server = spawn('node', ['scripts/serve-static.mjs'], { env: { ...process.env, PORT: String(port) }, stdio: 'ignore' })
  try {
    await expect(async () => {
      expect((await page.request.get(`http://localhost:${port}/`)).ok()).toBe(true)
    }).toPass()
    await page.goto(`http://localhost:${port}/`)
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, { timeout: 20000 })
    await workerIsDone(page)
    server.kill()
    await stopWorker(page)
    await page.goto(`http://localhost:${port}/blog?tag=nuxt`)
    await expect(page.locator('.blog-entry').first()).toBeVisible()
    await page.goto(`http://localhost:${port}/no-such-page`)
    await expect(page.locator('body')).toContainText('no uplink')
  } finally {
    server.kill()
  }
})

test('offline: the main pages open, and so does what was opened before', async ({ page }) => {
  const port = 4175 + 2 * test.info().parallelIndex
  const at = (path: string) => `http://localhost:${port}${path}`
  const server = spawn('node', ['scripts/serve-static.mjs'], { env: { ...process.env, PORT: String(port) }, stdio: 'ignore' })
  const kept = (path: string) => page.evaluate(async (url) => !!await caches.match(url, { ignoreVary: true }), at(path))
  try {
    await expect(async () => {
      expect((await page.request.get(at('/'))).ok()).toBe(true)
    }).toPass()
    // the first page of a first visit, then one through a link
    await page.goto(at('/museum'))
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, { timeout: 20000 })
    await expect.poll(() => kept('/museum')).toBe(true)
    await page.locator('.nav-link', { hasText: 'blog' }).click()
    await page.locator('.blog-entry', { hasText: 'merge vs rebase' }).locator('a').first().click()
    await expect(page).toHaveURL(/git-merge-vs-rebase$/)
    await expect.poll(() => kept('/blog/git-merge-vs-rebase')).toBe(true)
    await workerIsDone(page)
    server.kill()
    await stopWorker(page)
    for (const path of ['/', '/about', '/projects', '/blog', '/contact', '/cv', '/museum', '/blog/git-merge-vs-rebase']) {
      await page.goto(at(path))
      await expect(page.locator('h1').first(), path).toBeVisible()
      // alive, not only the html: the clock in the status bar runs
      await expect(page.locator('.status-bar'), path).toContainText(/\d\d:\d\d/)
      await expect(page.locator('.error-code'), path).toHaveCount(0)
    }
    await page.goto(at('/life'))
    await expect(page.locator('body')).toContainText('no uplink')
  } finally {
    server.kill()
  }
})

test('closing a modal leaves the page where it was, with reduced motion too', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.locator('.nav-brand').focus()
  await pressTerminalKey(page)
  await page.keyboard.press('Escape')
  await expect(page.locator('.terminal-window')).toHaveCount(0)
  await page.locator('.hero-name').evaluate(() => window.scrollTo(0, 900))
  const before = await page.evaluate(() => window.scrollY)
  expect(before).toBeGreaterThan(500)
  await pressTerminalKey(page)
  await page.keyboard.press('Escape')
  await expect(page.locator('.terminal-window')).toHaveCount(0)
  expect(await page.evaluate(() => window.scrollY)).toBe(before)
})

test('a file that appears in an empty folder can be deleted right away', async ({ page }) => {
  await bootWith(page, ['mkdir empty'])
  await icon(page, 'files').click()
  const files = page.locator('.files')
  await files.locator('.files-file', { hasText: 'empty/' }).click()
  await page.evaluate(() => {
    const key = 'lv-terminal-fs'
    const fs = JSON.parse(localStorage.getItem(key) ?? '{}') as Record<string, unknown>
    fs['empty/new.txt'] = { dir: false, content: '' }
    const newValue = JSON.stringify(fs)
    localStorage.setItem(key, newValue)
    window.dispatchEvent(new StorageEvent('storage', { key, newValue }))
  })
  const row = files.locator('.files-file', { hasText: 'new.txt' })
  await row.focus()
  await page.keyboard.press('Delete')
  await expect(row).toHaveCount(0)
})
