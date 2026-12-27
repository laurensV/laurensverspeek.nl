/* eslint-disable */
/*
 * lvOS Time Machine — service-worker half.
 *
 * This file is IMPORTED into the site's existing Workbox service worker
 * (app/sw.ts, as its first statement), so there is only ever one SW
 * controlling the origin. It stays completely dormant during normal browsing:
 * the fetch listener returns without touching the event unless you are actively
 * "time-travelling", so the PWA's offline behaviour is untouched.
 *
 * When travelling, every same-origin GET is answered from a past *build* of this
 * very site, pulled from jsDelivr by its gh-pages commit SHA and cached. Because
 * we map by pathname, the old build's absolute asset/link URLs (/_nuxt/…, /blog)
 * resolve straight into the snapshot with zero rewriting — you get the real old
 * site, links and all. An overlay bar is injected into every page so you can
 * always return to the present, even if the old build's own JS is broken.
 *
 * The source repo the builds are mirrored from (public → jsDelivr has CORS):
 */
const TM_REPO = 'laurensV/laurensverspeek.nl'
const cdnUrl = (sha, path) => `https://cdn.jsdelivr.net/gh/${TM_REPO}@${sha}${path}`

// current travel target, or null when in the present. Kept in memory for a
// synchronous fetch-handler decision, and mirrored to a cache so it survives the
// SW being killed and restarted mid-visit. (The minified worker shares this
// global scope, so no one- or two-letter names in this file.)
let tmTarget = null
// set once somebody travels or returns, so a slow restore can't undo that
let tmTouched = false

const TM_STATE_CACHE = 'tm-state'
const TM_STATE_KEY = 'https://time-machine.local/state'
const snapCache = (sha) => 'tm-snap-' + sha

// SW machinery that must always come from the LIVE origin, never a snapshot —
// otherwise the SW could never update itself out of a bad old build.
const TM_EXCLUDE = /^\/(sw\.js|sw-timemachine\.js|workbox-[^/]+\.js|registerSW\.js|manifest\.webmanifest|favicon\.ico)$/

async function tmPersist(state) {
  try {
    const cache = await caches.open(TM_STATE_CACHE)
    if (state) await cache.put(TM_STATE_KEY, new Response(JSON.stringify(state)))
    else await cache.delete(TM_STATE_KEY)
  } catch {}
}

async function tmRestore() {
  try {
    const cache = await caches.open(TM_STATE_CACHE)
    const res = await cache.match(TM_STATE_KEY)
    // a message or an exit may have been quicker than this
    const state = res && await res.json()
    if (state && !tmTouched) tmTarget = state
  } catch {}
}
// The browser stops an idle worker after half a minute and starts it again for
// the next request, which is then here before the state is back. That request has
// to wait for it: answered from the present, a click in an old build would land
// on today's site (see the fetch listener).
let tmRestored = false
const tmReady = tmRestore().then(() => { tmRestored = true })

const TM_TYPES = {
  html: 'text/html; charset=utf-8',
  js: 'application/javascript; charset=utf-8',
  mjs: 'application/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  json: 'application/json; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  ico: 'image/x-icon',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  txt: 'text/plain; charset=utf-8',
  xml: 'application/xml',
  map: 'application/json',
  wasm: 'application/wasm',
  webmanifest: 'application/manifest+json',
  webm: 'video/webm',
  mp4: 'video/mp4'
}
const tmContentType = (path) => {
  const ext = /\.([a-z0-9]+)$/i.exec(path)?.[1]?.toLowerCase()
  return ext ? TM_TYPES[ext] : undefined
}

// A path → the snapshot file(s) to try. Navigations resolve to the matching
// static HTML file the way GitHub Pages would (/about → /about/index.html), with
// a couple of fallbacks; assets map 1:1.
function tmCandidates(pathname, isNav) {
  if (!isNav) return [pathname]
  if (pathname === '/') return ['/index.html']
  if (pathname.endsWith('/')) return [pathname + 'index.html', '/404.html']
  if (!/\.[a-z0-9]+$/i.test(pathname)) return [pathname + '/index.html', pathname + '.html', '/404.html']
  return [pathname, '/404.html']
}

// The overlay injected into every snapshot page. It's collapsible so it never
// permanently blocks the old site's footer: the ⏱ checkbox (checked = open)
// slides the full bar away to a tiny corner handle that brings it back on click
// (and peeks it on hover). CSS-only — the old build's own JS may be broken, and
// a checkbox toggle keeps working regardless.
function tmOverlay(html, state) {
  const date = (state.date || '').replace(/[<>&"]/g, '')
  const short = (state.sha || '').slice(0, 7)
  const css =
    '<style id="__tm_style">' +
    '#__tm_ck{position:absolute;width:0;height:0;opacity:0;pointer-events:none;}' +
    '#__tm_bar{position:fixed;left:0;right:0;bottom:0;z-index:2147483647;' +
    'display:flex;gap:.6rem;align-items:center;justify-content:center;flex-wrap:wrap;' +
    'padding:.4rem .8rem;background:#101014;color:#f5f5f7;border-top:2px solid #ffba00;' +
    "font:600 12px/1.4 'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,monospace;" +
    'box-shadow:0 -6px 24px rgba(0,0,0,.35);transition:transform .25s ease;}' +
    '#__tm_handle{position:fixed;left:.6rem;bottom:.6rem;z-index:2147483647;display:none;' +
    'align-items:center;gap:.35rem;padding:.3rem .55rem;background:#101014;color:#ffba00;' +
    'border:1px solid #ffba00;border-radius:999px;cursor:pointer;' +
    "font:700 12px/1 'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,monospace;" +
    'box-shadow:0 2px 12px rgba(0,0,0,.4);}' +
    '#__tm_ck:not(:checked)~#__tm_bar{transform:translateY(110%);}' +
    '#__tm_ck:not(:checked)~#__tm_handle{display:inline-flex;}' +
    // hover-peek is mouse-only: touch browsers stick :hover on the last tap,
    // which would hold the bar open right after tapping ▾ to collapse it
    '@media (hover:hover){' +
    '#__tm_handle:hover~#__tm_bar{transform:none;}' +
    // the peeked bar slides up OVER the handle and steals its :hover — without
    // this the bar instantly collapses again (flicker loop); hovering the bar
    // itself must also hold it open, so you can reach its buttons
    '#__tm_ck:not(:checked)~#__tm_bar:hover{transform:none;}' +
    '}' +
    '.__tm_link{color:#101014;background:#ffba00;text-decoration:none;' +
    'padding:.26rem .7rem;border-radius:999px;font-weight:700;white-space:nowrap;}' +
    '.__tm_min{cursor:pointer;color:#f5f5f7;opacity:.55;padding:0 .3rem;font-weight:700;user-select:none;}' +
    '.__tm_min:hover{opacity:1;}' +
    // fatten the collapse toggle, the show-bar handle and the return link to
    // ~44px touch targets on coarse pointers (they're tiny for a mouse)
    '@media (pointer:coarse){' +
    '.__tm_min{padding:.5rem .7rem;opacity:.75;}' +
    '#__tm_handle{padding:.55rem .8rem;}' +
    '.__tm_link{padding:.5rem .9rem;}' +
    '}' +
    '</style>'
  const bar =
    '<input type="checkbox" id="__tm_ck" checked aria-hidden="true">' +
    '<label id="__tm_handle" for="__tm_ck" title="time machine — show bar" ' +
    'role="button" aria-label="Show time machine bar">⏱ <span style="opacity:.6">' + short + '</span></label>' +
    '<div id="__tm_bar" role="status">' +
    '<span style="opacity:.92">⏱ time machine — viewing this site as it was on ' +
    '<b style="color:#ffba00">' + date + '</b> <span style="opacity:.5">· ' + short + '</span></span>' +
    '<a href="/?__tm_exit=1" class="__tm_link">↩ return to the present</a>' +
    '<label class="__tm_min" for="__tm_ck" title="collapse" aria-label="Collapse time machine bar">▾</label>' +
    '</div>'
  const inject = css + bar
  if (html.includes('</body>')) return html.replace('</body>', inject + '</body>')
  if (html.includes('</html>')) return html.replace('</html>', inject + '</html>')
  return html + inject
}

// resolves to the response, null for a real CDN 404, or the string 'network'
// when jsDelivr couldn't be reached at all — the two must render differently
async function tmFetchInto(cache, sha, path) {
  const url = cdnUrl(sha, path)
  let res = await cache.match(url)
  if (res) return res
  try {
    res = await fetch(url, { redirect: 'follow' })
  } catch {
    return 'network'
  }
  if (res && res.ok) {
    try { await cache.put(url, res.clone()) } catch {}
    return res
  }
  // only a real CDN 404 means "not in this snapshot" — any other status
  // (429 rate-limit, 403/5xx, a proxy's block page, an opaque status 0) is
  // the archive failing to answer, and must render as unreachable, not 404
  return res && res.status === 404 ? null : 'network'
}

async function tmServe(request, url, state) {
  const isNav = request.mode === 'navigate'
  const cache = await caches.open(snapCache(state.sha))
  let networkFailed = false
  for (const path of tmCandidates(url.pathname, isNav)) {
    const res = await tmFetchInto(cache, state.sha, path)
    if (res === 'network') { networkFailed = true; continue }
    if (!res) continue
    if (isNav || /\.html$/i.test(path)) {
      const html = tmOverlay(await res.text(), state)
      return new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } })
    }
    const headers = new Headers(res.headers)
    const type = tmContentType(path)
    if (type) headers.set('content-type', type)
    headers.delete('content-security-policy')
    return new Response(res.body, { status: 200, headers })
  }
  if (isNav && networkFailed) {
    // don't tell the visitor the page "did not exist" when the truth is we
    // couldn't reach the archive (blocked/offline jsDelivr is common on
    // corporate networks) — the overlay's return link is the way out
    return new Response(
      tmOverlay('<!doctype html><meta charset=utf-8><title>snapshot archive unreachable</title>' +
        '<body style="background:#101014;color:#f5f5f7;font-family:monospace;padding:3rem;text-align:center">' +
        '<h1>couldn\'t reach the snapshot archive</h1>' +
        '<p>Past builds are served from cdn.jsdelivr.net, which didn\'t answer — it may be blocked on this network, or you\'re offline.</p>' +
        '<p>Try again in a moment, or return to the present below.</p></body>', state),
      { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } }
    )
  }
  if (isNav) {
    return new Response(
      tmOverlay('<!doctype html><meta charset=utf-8><title>not in this snapshot</title>' +
        '<body style="background:#101014;color:#f5f5f7;font-family:monospace;padding:3rem;text-align:center">' +
        '<h1>404 — that page did not exist yet</h1><p>This path was not part of the site on this date.</p></body>', state),
      { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } }
    )
  }
  return new Response('', { status: 404 })
}

async function tmExit() {
  tmTouched = true
  tmTarget = null
  await tmPersist(null)
  return Response.redirect('/', 302)
}

// Nuke the Time Machine entirely (the escape hatch of last resort): drop all its
// caches and unregister the SW, then land on a clean present.
async function tmKill() {
  tmTouched = true
  tmTarget = null
  try {
    const keys = await caches.keys()
    await Promise.all(keys.filter((k) => k === TM_STATE_CACHE || k.startsWith('tm-snap-')).map((k) => caches.delete(k)))
  } catch {}
  try { await self.registration.unregister() } catch {}
  return Response.redirect('/', 302)
}

self.addEventListener('message', (event) => {
  const data = event.data || {}
  const port = event.ports && event.ports[0]
  const reply = (msg) => { if (port) port.postMessage(msg) }
  if (data.type === 'tm-travel' && data.sha) {
    tmTouched = true
    tmTarget = { sha: data.sha, date: data.date || '', source: data.source || '', subject: data.subject || '' }
    event.waitUntil(tmPersist(tmTarget).then(() => reply({ ok: true, active: tmTarget })))
  } else if (data.type === 'tm-return') {
    tmTouched = true
    tmTarget = null
    event.waitUntil(tmPersist(null).then(() => reply({ ok: true, active: null })))
  } else if (data.type === 'tm-status') {
    event.waitUntil(tmReady.then(() => reply({ ok: true, active: tmTarget })))
  }
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  let url
  try { url = new URL(request.url) } catch { return }
  if (url.origin !== self.location.origin) return

  // controls work whether or not we're currently travelling
  if (url.searchParams.has('notimemachine')) {
    event.stopImmediatePropagation()
    event.respondWith(tmKill())
    return
  }
  if (url.searchParams.has('__tm_exit')) {
    event.stopImmediatePropagation()
    event.respondWith(tmExit())
    return
  }

  if (TM_EXCLUDE.test(url.pathname)) return
  if (!tmRestored) {
    // just started: once the state is known, serve the past or let the site's
    // own rules (tmPresent, from app/sw.ts) answer after all
    event.stopImmediatePropagation()
    event.respondWith(tmReady.then(() => tmTarget ? tmServe(request, url, tmTarget) : self.tmPresent(event)))
    return
  }

  // the common path: not travelling → hands off entirely to Workbox
  if (!tmTarget) return

  // claim the event so Workbox's listener (registered after this import) won't
  // also try to respond, then serve the request from the frozen snapshot
  const state = tmTarget
  event.stopImmediatePropagation()
  event.respondWith(tmServe(request, url, state))
})
