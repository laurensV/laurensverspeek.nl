import { test, expect } from '@playwright/test'
import { pressTerminalKey } from './helpers'

test('navbar gains a divider once scrolled', async ({ page }) => {
  await page.goto('/')
  await page.locator('.hero-name').waitFor()
  await expect(page.locator('.app-navbar')).not.toHaveClass(/is-scrolled/)
  await page.mouse.wheel(0, 400)
  await expect(page.locator('.app-navbar')).toHaveClass(/is-scrolled/)
})

test('navbar search button opens the command palette', async ({ page }) => {
  await page.goto('/')
  await page.locator('.hero-name').waitFor()
  await page.locator('.nav-search').click()
  await expect(page.locator('.palette-window')).toBeVisible()
})

test('full-screen mobile menu opens and navigates', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 })
  await page.goto('/')
  await page.locator('.nav-toggle').click()
  await expect(page.locator('.mobile-menu')).toBeVisible()
  await page.locator('.mobile-link', { hasText: 'projects' }).click()
  await expect(page).toHaveURL(/\/projects/)
})

test('mobile menu stays reachable while open (scroll is locked)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 })
  await page.goto('/')
  await page.locator('.nav-toggle').click()
  await expect(page.locator('.mobile-menu')).toBeVisible()
  // the document is frozen while the menu is open
  await expect(page.locator('body')).toHaveCSS('position', 'fixed')
  // trying to scroll the page behind must not drag the [close] button away
  await page.mouse.wheel(0, 800)
  const toggle = page.locator('.nav-toggle')
  await expect(toggle).toBeInViewport()
  await expect(toggle).toHaveText('[close]')
  // and it still closes, restoring normal scrolling
  await toggle.click()
  await expect(page.locator('.mobile-menu')).toHaveCount(0)
  await expect(page.locator('body')).not.toHaveCSS('position', 'fixed')
})

test('Escape closes the mobile menu and restores focus to the toggle', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 })
  await page.goto('/')
  await page.locator('.nav-toggle').click()
  const menu = page.locator('.mobile-menu')
  await expect(menu).toBeVisible()
  await expect(menu).toHaveAttribute('role', 'dialog')
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await expect(page.locator('.nav-toggle')).toBeFocused()
})

test('scroll-progress rail fills as the page scrolls', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 500 })
  await page.goto('/')
  await page.locator('.hero-name').waitFor()
  const fill = page.locator('.scroll-rail-fill')
  const scaleAt = async () =>
    fill.evaluate((el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).a)
  expect(await scaleAt()).toBeCloseTo(0, 1)
  await page.mouse.wheel(0, 1200)
  await expect.poll(scaleAt).toBeGreaterThan(0)
})

test('mobile menu search opens the palette', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 })
  await page.goto('/')
  await page.locator('.nav-toggle').click()
  await page.locator('.mobile-search').click()
  await expect(page.locator('.palette-window')).toBeVisible()
})

test('status bar easter eggs cycle presence, line endings and language', async ({ page }) => {
  await page.goto('/')
  await page.locator('.hero-name').waitFor()
  const online = page.locator('.status-online')
  await expect(online).toContainText('online')
  await online.click()
  await expect(online).toContainText('away')

  const eol = page.locator('.status-eol')
  await expect(eol).toHaveText('LF')
  await eol.click()
  await expect(eol).toHaveText('CRLF')

  const lang = page.locator('.status-lang')
  await expect(lang).toHaveText('Vue')
  await lang.click()
  await expect(lang).toHaveText('TypeScript')
})

test('footer text links use the dotted style; see-all links have an arrow', async ({ page }) => {
  await page.goto('/')
  await page.locator('.hero-name').waitFor()
  // see-all link on the home page carries its animated arrow
  await expect(page.locator('.see-all .see-all-arrow').first()).toBeVisible()
  // footer text affordance gets the dotted underline (icon social links do
  // not) — it's a link-styled button now, so keyboards can operate it too
  const footerLink = page.locator('.app-footer .terminal-hint .footer-action').first()
  await footerLink.scrollIntoViewIfNeeded()
  const styles = await footerLink.evaluate((el) => ({
    line: getComputedStyle(el).textDecorationLine,
    dot: getComputedStyle(el, '::after').borderBottomStyle
  }))
  expect(styles.line).toBe('none')
  expect(styles.dot).toBe('dotted')
  const social = await page.locator('.app-footer .social-link').first().evaluate(
    (el) => getComputedStyle(el, '::after').borderBottomStyle
  )
  expect(social).not.toBe('dotted')
})

test('navbar shows the >_ brand mark and links the svg favicon', async ({ page }) => {
  await page.goto('/')
  await page.locator('.hero-name').waitFor()
  await expect(page.locator('.nav-brand .brand-mark svg')).toBeAttached()
  await expect(page.locator('link[rel="icon"][type="image/svg+xml"]')).toHaveAttribute('href', '/favicon.svg')
})

test('? opens the shortcuts cheatsheet', async ({ page }) => {
  await page.goto('/')
  await page.locator('.hero-name').waitFor()
  // retry until the global key handler has hydrated (a press before that is missed)
  await expect(async () => {
    await page.keyboard.press('?')
    await expect(page.locator('.shortcuts-window')).toBeVisible({ timeout: 500 })
  }).toPass({ timeout: 6000 })
  await expect(page.locator('.shortcuts-window')).toContainText('command palette')
  await page.keyboard.press('Escape')
  await expect(page.locator('.shortcuts-window')).toHaveCount(0)
})

test('/desktop route boots straight into lvOS', async ({ page }) => {
  await page.goto('/desktop')
  // boots through the BIOS screen into the desktop
  await expect(page.locator('.lvos')).toBeVisible({ timeout: 10000 })
  // the route locks page scroll so no dead scrollbar sits behind the desktop
  await expect(page.locator('html')).toHaveClass(/is-lvos/)
})

test('footer link boots the desktop', async ({ page }) => {
  await page.goto('/')
  await page.locator('.hero-name').waitFor()
  // the boot splash covers the page briefly; let it clear before clicking
  await page.locator('.boot-splash').waitFor({ state: 'detached', timeout: 8000 }).catch(() => {})
  const bootLink = page.locator('.app-footer .footer-action', { hasText: 'boot lvOS' })
  await bootLink.waitFor()
  // the footer sits behind the fixed status bar and shifts while stats load, so
  // dispatch the click directly on the link — it still fires its @click handler
  await bootLink.evaluate((el) => (el as HTMLElement).click())
  await expect(page.locator('.lvos, .boot')).toBeVisible({ timeout: 10000 })
})

test('resume PDF is generated and downloadable', async ({ request }) => {
  const res = await request.get('/laurens-verspeek-resume.pdf')
  expect(res.status()).toBe(200)
  expect(res.headers()['content-type']).toContain('pdf')
})

test('vim keys scroll the page: j, G and gg', async ({ page }) => {
  await page.goto('/about')
  await page.locator('h1').waitFor()
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  await page.keyboard.press('j')
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
  // G jumps (well) past a single j-step, gg returns to the very top
  await page.keyboard.press('Shift+G')
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(300)
  await page.keyboard.press('g')
  await page.keyboard.press('g')
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
})

test('vim scrolling stays instant under reduced motion and quiet in inputs', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  // short viewport so the contact page is guaranteed to be scrollable
  await page.setViewportSize({ width: 900, height: 480 })
  await page.goto('/contact')
  await page.locator('h1').waitFor()
  // typing j into the contact wizard input must NOT scroll the page
  const input = page.locator('input').first()
  await input.click()
  await input.press('j')
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  // pressing j outside the input scrolls immediately (auto behavior)
  await page.locator('h1').click()
  await page.keyboard.press('j')
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
})

test('subpages show a pwd-style breadcrumb with clickable parents', async ({ page }) => {
  await page.goto('/blog/rebuilding-this-site')
  const crumbs = page.locator('.crumbs')
  await expect(crumbs).toBeVisible()
  await expect(crumbs.locator('[aria-current="page"]')).toHaveText('rebuilding-this-site')
  await crumbs.locator('.crumbs-link', { hasText: 'blog' }).click()
  await expect(page).toHaveURL(/\/blog\/?$/)
  // the home page keeps no trail
  await page.goto('/')
  await page.locator('.hero-name').waitFor()
  await expect(page.locator('.crumbs')).toHaveCount(0)
  // /life opts out: the strip would shrink its full-viewport board
  await page.goto('/life')
  await expect(page.locator('.life-canvas')).toBeVisible()
  await expect(page.locator('.crumbs')).toHaveCount(0)
})

test('footer build stamp opens git show in the terminal', async ({ page }) => {
  await page.goto('/')
  await page.locator('.hero-name').waitFor()
  await page.locator('.boot-splash').waitFor({ state: 'detached', timeout: 8000 }).catch(() => {})
  const stamp = page.locator('.build-stamp')
  await stamp.scrollIntoViewIfNeeded()
  await expect(stamp).toContainText(/built \d{4}-\d{2}-\d{2}/)
  const hash = page.locator('.build-hash')
  await expect(hash).toHaveText(/^[0-9a-f]{7,}$/)
  // clicking the hash opens the terminal on that commit
  await hash.evaluate((el) => (el as HTMLElement).click())
  await expect(page.locator('.terminal-window')).toBeVisible()
  await expect(page.locator('.terminal-output')).toContainText('commit')
})

test('vim go-to chords navigate: gb to blog, gh home', async ({ page }) => {
  await page.goto('/about')
  await page.locator('h1').waitFor()
  // the clock only renders once the client-side status bar mounts — a reliable
  // signal the layout has hydrated and useVimScroll's key listeners are live
  await page.locator('.status-clock').waitFor()
  await page.keyboard.press('g')
  await page.keyboard.press('b')
  await expect(page).toHaveURL(/\/blog\/?$/)
  await page.keyboard.press('g')
  await page.keyboard.press('h')
  await expect(page).toHaveURL(/\/$/)
  // a stale g (chord window expired) must not navigate
  await page.goto('/about')
  await page.locator('h1').waitFor()
  await page.locator('.status-clock').waitFor()
  await page.keyboard.press('g')
  await page.waitForTimeout(700)
  await page.keyboard.press('p')
  await page.waitForTimeout(200)
  await expect(page).toHaveURL(/\/about/)
})

test('footer build stamp links the changelog', async ({ page }) => {
  await page.goto('/')
  await page.locator('.hero-name').waitFor()
  await expect(page.locator('.build-changelog')).toHaveAttribute('href', '/changelog')
})

test('deep links flash their target section', async ({ page }) => {
  await page.goto('/blog/rebuilding-this-site')
  const heading = page.locator('.post-body h2[id]').first()
  await heading.waitFor()
  const id = await heading.getAttribute('id')
  await page.goto(`/blog/rebuilding-this-site#${id}`)
  await expect(page.locator(`#${id}`)).toHaveClass(/is-anchor-target/, { timeout: 5000 })
})

test('a pending g chord shows in the status bar', async ({ page }) => {
  await page.goto('/about')
  await page.locator('h1').waitFor()
  // wait for the client status bar (its clock) so the chord listeners are live
  await page.locator('.status-clock').waitFor()
  // chord navigation first, with no assertion inside the 500ms chord window
  await page.keyboard.press('g')
  await page.keyboard.press('b')
  await expect(page).toHaveURL(/\/blog\/?$/)
  await expect(page.locator('.status-pending')).toHaveCount(0)
  // an armed chord shows the which-key hint, and expires back to nothing
  await page.keyboard.press('g')
  await expect(page.locator('.status-pending')).toHaveText('g-')
  await expect(page.locator('.status-pending')).toHaveCount(0)
})

test('the live visitor badge stays hidden when no cursors relay is configured', async ({ page }) => {
  await page.goto('/')
  await page.locator('.hero-name').waitFor()
  await expect(page.locator('.status-visitors')).toHaveCount(0)
})

test('a route progress bar appears during navigation', async ({ page }) => {
  await page.goto('/')
  await page.locator('.hero-name').waitFor()
  const bar = page.locator('.route-progress')
  await expect(bar).toBeAttached()
  // the active phase can last only milliseconds on a prerendered site, so
  // watch for it with a MutationObserver instead of racing a selector poll
  await page.evaluate(() => {
    const el = document.querySelector('.route-progress')!
    window.__sawProgress = false
    new MutationObserver(() => {
      if (el.classList.contains('is-active')) window.__sawProgress = true
    }).observe(el, { attributes: true })
  })
  await page.locator('.app-navbar a', { hasText: 'projects' }).first().click()
  await expect(page).toHaveURL(/\/projects/)
  await expect.poll(() => page.evaluate(() => window.__sawProgress)).toBe(true)
})

test('keyboard focus shows a ring on nav links but not on the terminal input', async ({ page }) => {
  await page.goto('/')
  await page.locator('.hero-name').waitFor()
  // a nav link gets the outline ring when focused via keyboard
  const link = page.locator('.app-navbar .nav-link').first()
  await link.focus()
  const outline = await link.evaluate((el) => getComputedStyle(el).outlineWidth)
  expect(parseFloat(outline)).toBeGreaterThan(0)
  // the terminal input stays chrome-free like a real terminal — its blinking
  // caret is the focus indicator (no outline, no box-shadow ring)
  await pressTerminalKey(page)
  const input = page.locator('#terminal-input')
  await input.focus()
  const styles = await input.evaluate((el) => {
    const computed = getComputedStyle(el)
    return { shadow: computed.boxShadow, outline: computed.outlineStyle }
  })
  expect(styles.shadow).toBe('none')
  expect(styles.outline).toBe('none')
})

test('the theme toggle flips the theme (with a reveal where supported)', async ({ page }) => {
  await page.goto('/')
  await page.locator('.hero-name').waitFor()
  const theme = () => page.evaluate(() => document.documentElement.getAttribute('data-theme') ?? document.documentElement.className)
  const before = await theme()
  await page.locator('.status-item.status-button[title="Toggle theme"]').click()
  await expect.poll(theme).not.toBe(before)
})

test('triple-clicking the brand glyph toggles CRT mode', async ({ page }) => {
  await page.goto('/')
  await page.locator('.hero-name').waitFor()
  const mark = page.locator('.nav-brand .brand-mark')
  // one action, three rapid clicks — separate click() calls can drift past
  // the 600ms triple-click window on a loaded machine
  await mark.click({ clickCount: 3 })
  await expect(page.locator('html')).toHaveClass(/crt-mode/)
  // and it stayed on the home page (the glyph doesn't navigate)
  await expect(page).toHaveURL(/\/$/)
})

declare global {
  interface Window {
    lv: {
      hunt(): string
      solve(g: unknown): string
      vault: { pass: string }
      decode(reveal?: string): string
      codes: number[]
      finish(a?: string, b?: string): string
    }
    __sawProgress?: boolean
  }
}

test('the console dev hunt runs five rounds and unlocks the backstage reward', async ({ page }) => {
  await page.goto('/')
  await page.locator('.hero-name').waitFor()
  // the hunt object is exposed on window
  expect(await page.evaluate(() => typeof window.lv?.hunt)).toBe('function')
  // solving before starting is refused
  expect(await page.evaluate(() => window.lv.solve('inspect'))).toBe('not-started')
  expect(await page.evaluate(() => window.lv.hunt())).toBe('round-1')

  // R1 · base64 decodes to the answer
  expect(await page.evaluate(() => atob('aW5zcGVjdA=='))).toBe('inspect')
  // a wrong answer keeps you on the round
  expect(await page.evaluate(() => window.lv.solve('nope'))).toBe('wrong')
  expect(await page.evaluate(() => window.lv.solve('inspect'))).toBe('round-2')

  // R2 · inspect a live object and read the value out of it
  expect(await page.evaluate(() => window.lv.vault.pass)).toBe('otter')
  expect(await page.evaluate(() => window.lv.solve('otter'))).toBe('round-3')

  // R3 · the answer lives in a function's own source
  expect(await page.evaluate(() => String(window.lv.decode))).toContain('kernel')
  expect(await page.evaluate(() => window.lv.solve('kernel'))).toBe('round-4')

  // R4 · char codes reconstruct the word
  expect(await page.evaluate(() => String.fromCharCode(...window.lv.codes))).toBe('packet')
  expect(await page.evaluate(() => window.lv.solve('packet'))).toBe('round-5')

  // R5 · feed rounds 3 and 4 back to earn the final word
  expect(await page.evaluate(() => window.lv.finish('nope', 'nope'))).not.toBe('access')
  expect(await page.evaluate(() => window.lv.finish('kernel', 'packet'))).toBe('access')
  expect(await page.evaluate(() => window.lv.solve('access'))).toBe('unlocked')
  // the win fires the fireworks show
  await expect(page.locator('.fireworks-overlay')).toHaveCount(1)

  // and the unlocked command reveals the backstage pass
  await pressTerminalKey(page)
  await page.fill('#terminal-input', 'backstage')
  await page.keyboard.press('Enter')
  await expect(page.locator('.terminal-output')).toContainText('ALL-ACCESS BACKSTAGE PASS')
})

test('the backstage command is inert until the hunt is solved', async ({ page }) => {
  await page.goto('/')
  await page.locator('.hero-name').waitFor()
  await pressTerminalKey(page)
  await page.fill('#terminal-input', 'backstage')
  await page.keyboard.press('Enter')
  // before the hunt it behaves exactly like a command that does not exist
  await expect(page.locator('.terminal-output')).toContainText('command not found: backstage')
})

test('the status bar shows a live clock', async ({ page }) => {
  await page.goto('/')
  await page.locator('.hero-name').waitFor()
  await expect(page.locator('.status-clock')).toHaveText(/\d{1,2}:\d{2}/)
})

test('the browser tab shows a prompt block and the last command while the terminal is open', async ({ page }) => {
  await page.goto('/')
  await page.locator('.hero-name').waitFor()
  const title = await page.title()
  const icon = page.locator('link[rel="icon"][type="image/svg+xml"]')
  await pressTerminalKey(page)
  await expect(icon).toHaveAttribute('href', /^data:image\/svg\+xml/)
  // switching theme updates the head (theme-color); icon and title must survive it
  await page.fill('#terminal-input', 'theme light')
  await page.keyboard.press('Enter')
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', /255, 255, 255|#ffffff/)
  await expect(icon).toHaveAttribute('href', /^data:image\/svg\+xml/)
  await expect(page).toHaveTitle(/^~ theme — /)
  await page.keyboard.press('Escape')
  await expect(icon).toHaveAttribute('href', /favicon\.svg$/)
  await expect(page).toHaveTitle(title)
})

test('theme-color meta follows the active theme', async ({ page }) => {
  await page.goto('/')
  await page.locator('.hero-name').waitFor()
  const meta = page.locator('meta[name="theme-color"]')
  await expect(meta).not.toHaveAttribute('content', '#ffba00')
  const dark = await meta.getAttribute('content')
  await page.locator('.status-item.status-button[title="Toggle theme"]').click()
  await expect.poll(() => meta.getAttribute('content')).not.toBe(dark)
})

test('project cards and detail pages share view-transition names', async ({ page }) => {
  await page.goto('/projects')
  await page.locator('.project-card').first().waitFor()
  const cardName = await page.locator('.project-card .title').first()
    .evaluate((el) => getComputedStyle(el).viewTransitionName)
  expect(cardName).toMatch(/^project-title-/)
  // the detail page's h1 carries the same name, so the browser morphs them
  const slug = cardName.replace('project-title-', '')
  await page.goto(`/projects/${slug}`)
  const detailName = await page.locator('h1.title')
    .evaluate((el) => getComputedStyle(el).viewTransitionName)
  expect(detailName).toBe(cardName)
  const thumbName = await page.locator('.detail-thumb')
    .evaluate((el) => getComputedStyle(el).viewTransitionName)
  expect(thumbName).toBe(`project-thumb-${slug}`)
})
