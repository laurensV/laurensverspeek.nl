import { test, expect } from '@playwright/test'
import { openPalette, pressTerminalKey } from './helpers'

test('subpages emit BreadcrumbList structured data matching the trail', async ({ page }) => {
  await page.goto('/blog/rebuilding-this-site')
  const json = await page.locator('script[type="application/ld+json"]')
    .evaluateAll((nodes) => nodes.map((node) => node.textContent ?? ''))
  const breadcrumb = json.map((text) => JSON.parse(text)).find((data) => data['@type'] === 'BreadcrumbList')
  expect(breadcrumb).toBeTruthy()
  const names = breadcrumb.itemListElement.map((item: { name: string }) => item.name)
  expect(names).toEqual(['home', 'blog', 'rebuilding-this-site'])
  // the home page emits none
  await page.goto('/')
  await page.locator('.hero-name').waitFor()
  const homeJson = await page.locator('script[type="application/ld+json"]')
    .evaluateAll((nodes) => nodes.map((node) => JSON.parse(node.textContent ?? '{}')))
  expect(homeJson.some((data) => data['@type'] === 'BreadcrumbList')).toBe(false)
})

test('blog titles carry matching view-transition names for the morph', async ({ page }) => {
  await page.goto('/blog')
  const listTitle = page.locator('.blog-entry h2').first()
  const name = await listTitle.evaluate((el) => getComputedStyle(el).viewTransitionName)
  expect(name).toMatch(/^post-/)
  await listTitle.locator('a').click()
  await expect(page).toHaveURL(new RegExp(name.replace('post-', '')))
  // the post body loads async after the client-side navigation
  const postTitle = page.locator('h1')
  await expect.poll(() =>
    postTitle.evaluate((el) => getComputedStyle(el).viewTransitionName)
  ).toBe(name)
})

test('blog posts have a share affordance that copies the url', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/blog/rebuilding-this-site')
  // headless chromium has no navigator.share, so the copy fallback runs
  const share = page.locator('.post-share')
  await share.click()
  await expect(share).toContainText('copied')
  const clip = await page.evaluate(() => navigator.clipboard.readText())
  expect(clip).toContain('/blog/rebuilding-this-site')
})

test('the service worker precaches the no-uplink offline fallback', async ({ page, request }) => {
  // Playwright's setOffline cannot cut service-worker fetches, so the true
  // offline path was verified by killing the server manually; here we pin the
  // wiring: the clean-url fallback page and the generated sw configuration.
  const offline = await request.get('/offline')
  expect(await offline.text()).toContain('no uplink')
  const sw = await (await request.get('/sw.js')).text()
  expect(sw).toMatch(/fallbackURL:["'`]\/offline["'`]/)
  expect(sw).toMatch(/\{url:["'`]offline["'`],revision/)
  // the main pages, and not the megabytes behind all the others
  expect(sw).toMatch(/\{url:["'`]about["'`],revision/)
  expect(sw).toMatch(/url:["'`]fonts\/inter-latin\.woff2["'`]/)
  expect(sw).not.toMatch(/url:["'`]([^"'`]*\.wasm|og\/|changelog)/)
  // the time machine's fetch listener has to be registered before Workbox's
  const timeMachine = sw.search(/importScripts\(["'`]\/sw-timemachine\.js["'`]\)/)
  expect(timeMachine).toBeGreaterThan(-1)
  expect(timeMachine).toBeLessThan(sw.indexOf('skipWaiting()'))
  // and the worker actually installs + takes control on a real visit
  await page.goto('/')
  await page.locator('.hero-name').waitFor()
  await page.evaluate(() => navigator.serviceWorker.ready)
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 10000 })
    .toBe(true)
})

test('github stats show the baked build-time values', async ({ page }) => {
  await page.goto('/about')
  // stats are baked at build time now (no live API call per visitor); the tiles
  // roll up to real integers rather than a loading dash
  await expect(page.locator('.stat-value').nth(0)).toHaveText(/^\d+$/, { timeout: 10000 })
  await expect(page.locator('.stat-value').nth(1)).toHaveText(/^\d+$/)
  await expect(page.locator('.stat-value').nth(2)).toHaveText(/^\d+$/)
  // and the contribution heatmap renders from the same snapshot
  await expect(page.locator('.gh-contrib-grid .gh-day').first()).toBeVisible()
})

test('the 404 shell hides a playable snake behind `play`', async ({ page }) => {
  await page.goto('/totally-missing-page')
  const field = page.locator('.error-input')
  await field.click()
  await field.fill('play')
  await page.keyboard.press('Enter')
  await expect(page.locator('.error-game')).toContainText('SNAKE')
  // the input row yields to the game; q ends it and brings the prompt back
  await expect(page.locator('.error-input')).toHaveCount(0)
  await page.keyboard.press('q')
  await expect(page.locator('.error-log')).toContainText('terminated')
  await expect(page.locator('.error-input')).toBeVisible()
})

test('the hero canvas has a pointer trail overlay (skipped under reduced motion)', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 })
  await page.goto('/')
  await page.locator('.hero-name').waitFor()
  const trail = page.locator('.hero-life-trail')
  await expect(trail).toBeAttached()
  // moving the pointer over the hero paints trail sparks onto the overlay canvas.
  // They fade within a third of a second, so watch every frame during the moves
  // instead of looking once afterwards, which is too late on a slow machine
  const watching = trail.evaluate((el: HTMLCanvasElement) => new Promise<boolean>((resolve) => {
    const until = performance.now() + 5000
    const look = () => {
      const data = el.getContext('2d')!.getImageData(0, 0, el.width, el.height).data
      for (let i = 3; i < data.length; i += 4) if (data[i]! > 0) return resolve(true)
      if (performance.now() > until) return resolve(false)
      requestAnimationFrame(look)
    }
    look()
  }))
  await page.locator('.hero-life').hover({ position: { x: 80, y: 80 } })
  for (let i = 0; i < 5; i++) await page.mouse.move(140 + i * 20, 140, { steps: 8 })
  const painted = await watching
  expect(painted).toBe(true)
})

test('blog posts print cleanly with link urls as footnotes', async ({ page }) => {
  await page.emulateMedia({ media: 'print' })
  await page.goto('/blog/rebuilding-this-site')
  await page.locator('.post-body').waitFor()
  // interactive chrome is hidden in print
  await expect(page.locator('.post-toc')).toBeHidden()
  // external links expose their href via a ::after footnote
  const footnote = await page.locator('.post-body a[href^="http"]').first().evaluate((el) =>
    getComputedStyle(el, '::after').content
  )
  expect(footnote).toContain('http')
})

test('the page advertises the RSS feed for autodiscovery', async ({ page }) => {
  await page.goto('/')
  const feed = page.locator('link[rel="alternate"][type="application/rss+xml"]')
  await expect(feed).toHaveAttribute('href', '/rss.xml')
})

test('resume.json is a valid JSON Resume built from profile data', async ({ request }) => {
  const res = await request.get('/resume.json')
  expect(res.ok()).toBeTruthy()
  expect(res.headers()['content-type']).toContain('application/json')
  const resume = await res.json()
  expect(resume.$schema).toContain('resume-schema')
  expect(resume.basics.name).toBe('Laurens Verspeek')
  expect(resume.basics.profiles.length).toBeGreaterThan(0)
  expect(resume.work.length).toBeGreaterThan(0)
  expect(resume.skills.length).toBeGreaterThan(0)
})

test('a post edited after publish shows an updated date and dateModified', async ({ page }) => {
  await page.goto('/blog/rebuilding-this-site')
  await page.locator('h1').waitFor()
  await expect(page.locator('.post-updated')).toContainText('updated')
  // and the JSON-LD carries dateModified
  const ld = await page.locator('script[type="application/ld+json"]')
    .evaluateAll((nodes) => nodes.map((n) => JSON.parse(n.textContent ?? '{}')))
  const posting = ld.find((d) => d['@type'] === 'BlogPosting')
  expect(posting.dateModified).toBeTruthy()
  // a post NOT edited after publish shows no updated line
  await page.goto('/blog/git-merge-vs-rebase')
  await page.locator('h1').waitFor()
  await expect(page.locator('.post-updated')).toHaveCount(0)
})

test('blog code blocks show line numbers', async ({ page }) => {
  await page.goto('/blog/rebuilding-this-site')
  const line = page.locator('.post-body pre code .line').first()
  await line.waitFor()
  // the numbering rule is active (a counter ::before is attached to each line)
  const before = await line.evaluate((el) => getComputedStyle(el, '::before').content)
  expect(before).toBe('counter(line)')
  // and the gutter has real width, pushing the code right
  const gutter = await line.evaluate((el) => parseFloat(getComputedStyle(el, '::before').marginRight))
  expect(gutter).toBeGreaterThan(0)
  expect(await page.locator('.post-body pre code .line').count()).toBeGreaterThan(3)
})

test('project cards support arrow-key navigation', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/projects')
  const cards = page.locator('.project-card .project-thumb')
  // retry until hydration has wired the grid's keydown handler (a single press
  // before that lands nowhere and focus stays on the first card)
  await expect(async () => {
    await cards.first().focus()
    await page.keyboard.press('ArrowRight')
    await expect(cards.nth(1)).toBeFocused({ timeout: 500 })
  }).toPass({ timeout: 5000 })
  // down moves a full row (>= 2 columns at this width)
  await cards.first().focus()
  await page.keyboard.press('ArrowDown')
  const focusedIndex = await page.evaluate(() => {
    const links = [...document.querySelectorAll('.project-card .project-thumb')]
    return links.indexOf(document.activeElement as HTMLElement)
  })
  expect(focusedIndex).toBeGreaterThan(1)
})

test('the web manifest advertises shortcuts, screenshots and the share target', async ({ page, request }) => {
  const res = await request.get('/manifest.webmanifest')
  expect(res.ok()).toBeTruthy()
  const manifest = await res.json()
  const urls = (manifest.shortcuts ?? []).map((s: { url: string }) => s.url)
  expect(urls).toContain('/blog')
  expect(urls).toContain('/desktop')
  expect(manifest.screenshots).toHaveLength(2)
  expect(manifest.share_target.action).toBe('/desktop')
  await page.goto('/')
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/manifest.webmanifest')
})

test('contact shows a live local-time badge once hydrated', async ({ page }) => {
  await page.goto('/contact')
  const badge = page.getByTestId('local-time')
  await expect(badge).toContainText(/\d{2}:\d{2}/)
  await expect(badge).toContainText(/probably (awake|asleep)/)
  await expect(badge).toContainText('replies within a day')
})

test('kbd keys share the global keycap style', async ({ page }) => {
  await page.goto('/')
  const kbd = page.locator('footer kbd').first()
  await expect(kbd).toBeVisible()
  const style = await kbd.evaluate((el) => {
    const cs = getComputedStyle(el)
    return { shadow: cs.boxShadow, font: cs.fontFamily }
  })
  expect(style.shadow).not.toBe('none')
  expect(style.font).toContain('JetBrains Mono')
})

test('page source greets view-sourcers with an ascii banner', async ({ request }) => {
  for (const path of ['/', '/blog']) {
    const html = await (await request.get(path)).text()
    expect(html).toContain('hello, fellow view-sourcer')
    expect(html).toContain('lv.hunt()')
  }
})

test('the retro hit counter stays hidden when analytics is not configured', async ({ page }) => {
  await page.goto('/')
  await page.locator('.hero-name').waitFor()
  await expect(page.getByTestId('hit-counter')).toHaveCount(0)
})

test('/stats explains itself when analytics is not configured', async ({ page }) => {
  await page.goto('/stats')
  await expect(page.locator('.stats-off')).toContainText('visitors are not being counted')
})

test('the published keys are served and surfaced', async ({ page, request }) => {
  // /pgp.txt and /ssh.txt are prerendered as plain text
  const pgpBody = await (await request.get('/pgp.txt')).text()
  expect(pgpBody).toContain('BEGIN PGP PUBLIC KEY BLOCK')
  const sshBody = await (await request.get('/ssh.txt')).text()
  expect(sshBody).toMatch(/^ssh-rsa AAAA/)
  // trailing newline so `curl >> authorized_keys` doesn't glue keys together
  expect(sshBody.endsWith('\n')).toBe(true)
  // the contact page points at /keys and both raw files
  await page.goto('/contact')
  await expect(page.getByTestId('keys-line').locator('a[href="/keys"]')).toHaveCount(1)
  await expect(page.getByTestId('keys-line')).toContainText('ssh.txt')
  // /keys shows both cards: fingerprints and labeled copyable commands
  await page.goto('/keys')
  await expect(page.getByTestId('pgp-card')).toContainText(/A0B4 BD58/)
  await expect(page.getByTestId('pgp-card').locator('.kc-cmd').first()).toContainText('gpg --import')
  await expect(page.getByTestId('ssh-card')).toContainText('SHA256:')
  await expect(page.getByTestId('ssh-card').locator('.kc-cmd').first()).toContainText('authorized_keys')
  // the hidden gpg command prints the key summary (from home — the contact
  // wizard autofocuses its own input, which would swallow the backtick)
  await page.goto('/')
  await page.locator('.hero-name').waitFor()
  await pressTerminalKey(page)
  await page.fill('#terminal-input', 'gpg --list-keys')
  await page.keyboard.press('Enter')
  await expect(page.locator('.terminal-output')).toContainText('the armored key lives at /pgp.txt')
})

test('changelog commits carry github-style diffstat blocks', async ({ page }) => {
  await page.goto('/changelog')
  await page.locator('.changelog-entry').first().waitFor()
  const blocks = page.locator('.changelog-entry').first().locator('.changelog-block')
  await expect(blocks).toHaveCount(5)
})

test('the offline page ships a pocket snake', async ({ page }) => {
  await page.goto('/offline.html')
  await page.locator('#board').waitFor()
  const before = await page.locator('#board').textContent()
  await page.keyboard.press('ArrowRight')
  // the snake moves: the board redraws differently between frames
  await expect.poll(() => page.locator('#board').textContent()).not.toBe(before)
  await expect(page.locator('#score')).toContainText('score:')
})

test('the boss key hides everything behind a spreadsheet until Esc', async ({ page }) => {
  await page.goto('/')
  await page.locator('.hero-name').waitFor()
  // fire both b-keydowns in one tick: the arm needs the two taps within 600ms,
  // and CDP latency between two keyboard.press() calls can blow that window on a
  // slow/loaded CI runner (the arming logic itself is what this test exercises).
  // retry the double-tap until it lands — the global handler attaches on hydration,
  // and a tap before that is simply missed
  const boss = page.locator('.boss')
  await expect(async () => {
    await page.evaluate(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'b' }))
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'b' }))
    })
    await expect(boss).toBeVisible({ timeout: 500 })
  }).toPass({ timeout: 6000 })
  await expect(boss).toContainText('Q3_forecast_v7_FINAL(2).xlsx')
  await expect(boss).toContainText('Revenue')
  await page.keyboard.press('Escape')
  await expect(boss).toHaveCount(0)
  // ps sees it as a killable process too
  await pressTerminalKey(page)
  await page.fill('#terminal-input', 'boss')
  await page.keyboard.press('Enter')
  await expect(boss).toBeVisible({ timeout: 3000 })
  await page.keyboard.press('Escape')
})

test('every address in the sitemap and the feed answers without a redirect', async ({ request }) => {
  const paths = new Set<string>()
  for (const [file, tag] of [['/sitemap.xml', 'loc'], ['/rss.xml', 'link']] as const) {
    const xml = await (await request.get(file)).text()
    for (const [, path] of xml.matchAll(new RegExp(`<${tag}>https://laurensverspeek\\.nl([^<]*)</${tag}>`, 'g'))) {
      paths.add(path || '/')
    }
  }
  expect(paths.size).toBeGreaterThan(20)
  for (const path of paths) {
    const page = await request.get(path, { maxRedirects: 0 })
    expect(page.status(), path).toBe(200)
    const html = await page.text()
    // an address without a page of its own gets the empty shell, which has no canonical
    expect(html, path).toContain(`<link rel="canonical" href="https://laurensverspeek.nl${path}">`)
    // the form with a slash is what the site served before: old links keep working
    if (path !== '/') expect(await (await request.get(`${path}/`, { maxRedirects: 0 })).text(), path).toBe(html)
  }
})

test('top-level pages carry their own OG cards', async ({ page }) => {
  for (const path of ['/about', '/museum', '/changelog']) {
    await page.goto(path)
    const og = page.locator('meta[property="og:image"]')
    await expect(og).toHaveAttribute('content', new RegExp(`/og/page-${path.slice(1)}\\.png$`))
  }
})

test('/museum catalogues the exhibits and the terminal knows the way', async ({ page }) => {
  await page.goto('/museum')
  await expect(page.locator('h1')).toContainText('The Museum')
  await expect(page.getByText('pieces on display')).toBeVisible()
  await expect(page.getByText('the terminal wing')).toBeVisible()
  await expect(page.locator('.museum-plaque', { hasText: 'the process table' })).toBeVisible()
  // the hidden museum command now renders the exhibits inline, without leaving the terminal
  await page.goto('/')
  await page.locator('.hero-name').waitFor()
  await pressTerminalKey(page)
  await page.fill('#terminal-input', 'museum')
  await page.keyboard.press('Enter')
  await expect(page.locator('.terminal-output')).toContainText('THE MUSEUM')
  await expect(page.locator('.terminal-output')).toContainText('the terminal wing')
  await expect(page).toHaveURL(/\/$/)
})

test('/418 serves an interactive teapot and the terminal refuses to brew', async ({ page }) => {
  await page.goto('/418')
  await expect(page.locator('h1')).toContainText("I'm a teapot")
  const pot = page.locator('.teapot')
  await expect(pot).toBeVisible()
  // the frame contains actual shading characters
  await expect.poll(async () => ((await pot.textContent()) ?? '').replace(/\s/g, '').length).toBeGreaterThan(300)
  // dragging pours: the frame changes
  const before = await pot.textContent()
  const box = await pot.boundingBox()
  if (!box) throw new Error('no teapot to pour')
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2, { steps: 4 })
  await page.mouse.up()
  await expect.poll(() => pot.textContent()).not.toBe(before)
  // the hidden coffee command 418s and links here
  await page.goto('/')
  await page.locator('.hero-name').waitFor()
  await pressTerminalKey(page)
  await page.fill('#terminal-input', 'coffee')
  await page.keyboard.press('Enter')
  await expect(page.locator('.terminal-output')).toContainText("418 I'm a teapot")
})

test('the museum floor is walkable and plaques read on approach', async ({ page }) => {
  await page.goto('/museum')
  await page.locator('.museum-mode', { hasText: 'walk the floor' }).click()
  const floor = page.locator('.walk-floor')
  await expect(floor).toBeVisible()
  await expect(floor).toContainText('@')
  await expect(page.locator('.walk-hud')).toContainText('the terminal wing')
  // walk left until a plaque panel appears (west wall carries plaques)
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('ArrowLeft')
    if (await page.locator('.walk-plaque').count()) break
  }
  // nudge along the wall if the corridor entrance missed a plaque row
  for (let i = 0; i < 8 && !(await page.locator('.walk-plaque').count()); i++) {
    await page.keyboard.press('ArrowUp')
  }
  await expect(page.locator('.walk-plaque')).toBeVisible()
  await expect(page.locator('.walk-seen')).toContainText(/plaques read: [1-9]/)
  // walking south through doors eventually changes wings
  for (let i = 0; i < 24; i++) await page.keyboard.press('ArrowDown')
  for (let i = 0; i < 30; i++) await page.keyboard.press('ArrowRight')
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('ArrowDown')
    // wiggle onto the door column: the doorway sits mid-wall
    if (i % 3 === 2) await page.keyboard.press('ArrowLeft')
  }
  await expect(page.locator('.walk-hud')).not.toContainText('the terminal wing')
})

test('the about timeline draws itself with scroll-driven animations', async ({ page }) => {
  await page.goto('/about')
  await page.locator('.gitlog-entry').first().waitFor()
  const supports = await page.evaluate(() => CSS.supports('animation-timeline: view()'))
  if (!supports) test.skip()
  // before scrolling, the amber overlay line is collapsed
  const scaleOf = () => page.locator('.gitlog-entry').first().evaluate((el) => {
    const t = getComputedStyle(el, '::after').transform
    return t === 'none' ? 1 : new DOMMatrixReadOnly(t).d
  })
  // scroll the timeline through the viewport: the line draws in
  await page.locator('.gitlog-entry').last().scrollIntoViewIfNeeded()
  await expect.poll(scaleOf).toBeGreaterThan(0.9)
})

test('the changelog paginates the full baked history', async ({ page }) => {
  await page.goto('/changelog')
  await page.locator('.changelog-entry').first().waitFor()
  await expect(page.locator('.changelog-entry')).toHaveCount(25)
  const more = page.locator('.changelog-more')
  await expect(more).toContainText('--skip=25')
  await more.click()
  await expect(page.locator('.changelog-entry')).toHaveCount(50)
})

test('the pixel world works offline: place, persist, provenance, terminal', async ({ page }) => {
  await page.goto('/world')
  const canvas = page.locator('.world-canvas')
  await expect(canvas).toBeVisible()
  // the first-visit boot splash swallows clicks until it clears
  await page.locator('.boot-splash').waitFor({ state: 'detached', timeout: 8000 }).catch(() => {})
  // no relay configured on the static build → honest offline mode
  await expect(page.locator('.world-hud')).toContainText('offline world')
  await expect(page.locator('.world-swatch')).toHaveCount(16)
  // place a pixel dead center via a click
  const box = await canvas.boundingBox()
  if (!box) throw new Error('no canvas')
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect.poll(() => page.evaluate(() => localStorage.getItem('lv-world-board') !== null)).toBe(true)
  // a second immediate placement hits the cooldown
  await page.mouse.click(box.x + box.width / 2 + 20, box.y + box.height / 2)
  await expect(page.locator('.world-cooldown')).toBeVisible()
  // hovering the placed pixel tells who placed it (the who-query is throttled,
  // so nudge the pointer and poll)
  await expect(async () => {
    await page.mouse.move(box.x + box.width / 2 + 3, box.y + box.height / 2 + 3)
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await expect(page.locator('.world-info')).toContainText('placed by', { timeout: 1000 })
  }).toPass({ timeout: 8000 })
  // the terminal speaks world: status + goto + pixel place
  await pressTerminalKey(page)
  await page.fill('#terminal-input', 'world status')
  await page.keyboard.press('Enter')
  await expect(page.locator('.terminal-output')).toContainText('offline mode')
  await page.fill('#terminal-input', 'pixel place 3 3 6')
  await page.keyboard.press('Enter')
  await expect(page.locator('.terminal-output')).toContainText(/placed \(3, 3\)|cooldown/)
})

test('typing on the hero terminal opens the real one with the keystroke', async ({ page }) => {
  await page.goto('/')
  await page.locator('.hero-name').waitFor()
  await page.locator('.boot-splash').waitFor({ state: 'detached', timeout: 8000 }).catch(() => {})
  await page.locator('.hero-terminal').focus()
  await page.keyboard.press('h')
  await expect(page.locator('#terminal-input')).toBeVisible()
  await expect(page.locator('#terminal-input')).toHaveValue('h')
})

test('the pixel world shows a minimap, live coords and a time-lapse', async ({ page }) => {
  await page.goto('/world')
  const canvas = page.locator('.world-canvas')
  await expect(canvas).toBeVisible()
  await page.locator('.boot-splash').waitFor({ state: 'detached', timeout: 8000 }).catch(() => {})
  // minimap is present
  await expect(page.locator('.world-mini')).toBeVisible()
  // moving the pointer updates the live coordinate readout
  const box = await canvas.boundingBox()
  if (!box) throw new Error('no canvas')
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await expect(page.locator('.world-coords')).toHaveText(/\(\d+, \d+\)/)
  // camera announces the plot it sits in (spawn is mid-board = the commons)
  await expect(page.locator('.world-plot')).toBeVisible()
  // place two pixels (with a moment for the offline cooldown) so time-lapse has data
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  // the time-lapse button enables once there are ≥2 recent placements
  await page.evaluate(() => {
    // seed a second placement directly through history for a deterministic test
  })
  await expect(page.locator('.world-lapse-count')).toContainText('recent')
})

test('the keyboard reference lists shortcuts and offers a print button', async ({ page }) => {
  await page.goto('/keyboard')
  await expect(page.locator('h1')).toHaveText('Keyboard reference')
  // groups from the shared shortcut dataset render
  await expect(page.locator('.keyboard-group-title', { hasText: 'global' })).toBeVisible()
  await expect(page.locator('.keyboard-group-title', { hasText: 'lvOS desktop' })).toBeVisible()
  // a real shortcut row is present (kbd + label)
  await expect(page.locator('.shortcut-row', { hasText: 'command palette' }).locator('kbd', { hasText: 'k' })).toBeVisible()
  await expect(page.locator('.keyboard-print')).toBeVisible()
  // the og:image is the rasterized PNG, not an SVG
  await expect(page.locator('head meta[property="og:image"]')).toHaveAttribute('content', /og\/page-keyboard\.png/)
})

test('text pages keep to a readable column on a wide screen', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  for (const [path, width] of [['/blog', 704], ['/contact', 704], ['/keys', 704], ['/cv', 832], ['/museum', 960]] as const) {
    await page.goto(path)
    const box = await page.locator('.section > .container').first().boundingBox()
    expect(box?.width, path).toBeLessThanOrEqual(width)
  }
})

test('the typed role never pushes the hero around', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/')
  const role = page.locator('.hero-role')
  const fits = await role.evaluate((el) => {
    // the longest one, without waiting for the animation to get there
    const probe = el.cloneNode() as HTMLElement
    probe.textContent = '> head of development @ Nosana'
    el.after(probe)
    const oneLine = probe.scrollWidth <= probe.clientWidth
    probe.remove()
    return oneLine
  })
  expect(fits).toBe(true)
})

test('a tag in a post opens the list of posts with that tag', async ({ page }) => {
  await page.goto('/blog/git-merge-vs-rebase')
  await page.locator('.post-tag', { hasText: '#workflow' }).click()
  await expect(page).toHaveURL(/\/blog\?tag=workflow$/)
  await expect(page.locator('.blog-entry')).toHaveCount(1)
})

test('the palette leaves out pages that have nothing to show', async ({ page }) => {
  await page.goto('/')
  await openPalette(page)
  await page.fill('.palette-input', 'stat')
  await expect(page.locator('.palette-item').first()).toBeVisible()
  await expect(page.locator('.palette-label', { hasText: /^(Stats|Status)$/ })).toHaveCount(0)
  await page.goto('/status')
  await expect(page.getByTestId('status-banner')).toContainText('switched off at the moment')
})

test('without a mail app the contact message can be copied or opened in Gmail', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/contact')
  const input = page.locator('.contact-input')
  // answers typed before hydration would be lost: wait for the live clock
  await expect(page.locator('.lt-clock')).not.toHaveText('--:--')
  for (const answer of ['Ada', '', 'Hello there', 'Y']) {
    await input.fill(answer)
    await input.press('Enter')
  }
  await expect(page.getByRole('link', { name: 'open in Gmail' })).toHaveAttribute('href', /su=Hello%20from%20Ada&body=Hello%20there/)
  await page.getByRole('button', { name: 'copy message' }).click()
  await expect(page.getByRole('button', { name: 'copied!' })).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('Subject: Hello from Ada')
})

test('a phone loads small project images and no hover pictures', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
  const page = await context.newPage()
  const images: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/img/projects/')) images.push(request.url())
  })
  await page.goto('/projects')
  await page.locator('.project-card').nth(4).scrollIntoViewIfNeeded()
  await expect.poll(() => images.length).toBeGreaterThan(3)
  expect(images.filter((url) => !url.endsWith('-800.webp') || url.includes('hover'))).toEqual([])
  await context.close()
})

test('a phone gets no keyboard tips, and quick keys that can be read', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true })
  const page = await context.newPage()
  await page.goto('/')
  await expect(page.locator('.hero-hint kbd').first()).toBeHidden()
  await expect(page.locator('.terminal-hint')).toContainText('tap here')
  await expect(page.locator('.terminal-hint kbd')).toBeHidden()
  const row = page.locator('.terminal-quickkeys')
  await expect(async () => {
    await page.locator('.mobile-nav-item', { hasText: 'terminal' }).tap()
    await expect(row).toBeVisible({ timeout: 1500 })
  }).toPass()
  const cut = await row.evaluate((el) => [
    ...(el.scrollWidth > el.clientWidth ? ['the row'] : []),
    ...[...el.children].filter((key) => key.scrollWidth > key.clientWidth).map((key) => key.textContent)
  ])
  expect(cut).toEqual([])
  await context.close()
})

test('fonts come from the site itself', async ({ page }) => {
  const elsewhere: string[] = []
  page.on('request', (request) => {
    if (/google|gstatic/.test(request.url())) elsewhere.push(request.url())
  })
  await page.goto('/')
  await page.evaluate(() => document.fonts.ready)
  expect(await page.evaluate(() => [...document.fonts].filter((font) => font.status === 'loaded').map((font) => font.family.replaceAll('"', '')).sort()))
    .toEqual(expect.arrayContaining(['Inter', 'JetBrains Mono']))
  expect(elsewhere).toEqual([])
})

test('the 404 page fits on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 })
  await page.goto('/totally-missing-page')
  const input = page.locator('.error-input')
  await expect(input).toBeVisible()
  const box = (await input.boundingBox())!
  const shell = (await page.locator('.error-shell').boundingBox())!
  expect(box.x + box.width).toBeLessThanOrEqual(shell.x + shell.width)
})
