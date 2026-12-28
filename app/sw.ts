// The site's one service worker, built to /sw.js by @vite-pwa/nuxt (buildSW
// strategy, see `pwa` in nuxt.config.ts). Runs in a worker, not in the app:
// no Nuxt auto-imports or composables in here.
import { clientsClaim } from '@vite-pwa/workbox-swkit/core'
import type { WorkboxPlugin } from '@vite-pwa/workbox-swkit/core/types'
import { CacheExpiration, ExpirationPlugin } from '@vite-pwa/workbox-swkit/expiration'
import { cleanupOutdatedCaches, PrecacheController, PrecacheFallbackPlugin, PrecacheRoute } from '@vite-pwa/workbox-swkit/precaching'
import { Route, Router } from '@vite-pwa/workbox-swkit/routing'
import { CacheFirst, NetworkFirst, StaleWhileRevalidate } from '@vite-pwa/workbox-swkit/strategies'

declare const self: ServiceWorkerGlobalScope & {
  // replaced at build time by the list of precached files
  __WB_MANIFEST: { url: string, revision: string | null }[]
  // how sw-timemachine.js hands a request back to the rules below
  tmPresent: (event: FetchEvent) => Promise<Response>
}

// lvOS Time Machine: must stay above every Workbox call, so its fetch listener
// runs before Workbox's. Dormant unless you're time-travelling, when it serves
// past builds of the site from jsDelivr (public/sw-timemachine.js).
importScripts('/sw-timemachine.js')

// registerType 'autoUpdate' only sets these two for generated workers; without
// them a new version would wait until every tab of the old one is closed
void self.skipWaiting()
clientsClaim()

// an own router instead of Workbox's shared one, so that the Time Machine can
// ask it for an answer too
const router = new Router()
self.tmPresent = (event) => router.handleRequest({ request: event.request, event }) ?? fetch(event.request)

// the main pages and what they start with (scripts/offline-files.mjs)
const precached = self.__WB_MANIFEST
const precacheController = new PrecacheController()
precacheController.precache(precached)
router.registerRoute(new PrecacheRoute(precacheController, {
  // these change what a page shows, not which page it is: a filtered blog list,
  // a shared link and a campaign link all have to open offline (_b is the build
  // number behind a page's payload)
  ignoreURLParametersMatching: [/^utm_/, /^fbclid$/, /^tag$/, /^share-/, /^_b$/]
}))
cleanupOutdatedCaches()

// everything else is too much to download up front: keep what was used.
// Data first: payloads, the git history, the list of deploys, the blog's database
router.registerRoute(new Route(
  ({ url, sameOrigin }) => sameOrigin && (url.pathname.endsWith('.json') || url.pathname.startsWith('/__nuxt_content/')),
  new NetworkFirst({
    cacheName: 'data',
    plugins: [new ExpirationPlugin({ maxEntries: 50 })] as WorkboxPlugin[]
  })
))

// scripts, styles and the database engine: the name changes with the content
const ASSETS = { cacheName: 'assets', maxEntries: 300 }
router.registerRoute(new Route(
  ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/_nuxt/'),
  new CacheFirst({
    cacheName: ASSETS.cacheName,
    plugins: [new ExpirationPlugin({ maxEntries: ASSETS.maxEntries })] as WorkboxPlugin[]
  })
))

router.registerRoute(new Route(
  ({ url, sameOrigin }) => sameOrigin && /\.(webp|png|svg|ico|jpe?g|gif|woff2)$/.test(url.pathname),
  new StaleWhileRevalidate({
    cacheName: 'images',
    plugins: [new ExpirationPlugin({ maxEntries: 80 })] as WorkboxPlugin[]
  })
))

// A page that was kept needs the scripts of its own build, and activating a new
// version throws the precached ones away: move them over while they are still here
const keepOldAssets = async () => {
  if (!await caches.has('pages')) return
  const current = new Set(precached.map((entry) => new URL(typeof entry === 'string' ? entry : entry.url, self.location.origin).pathname))
  const old = await caches.open(precacheController.strategy.cacheName)
  const assets = await caches.open(ASSETS.cacheName)
  const expiration = new CacheExpiration(ASSETS.cacheName, { maxEntries: ASSETS.maxEntries })
  for (const request of await old.keys()) {
    const { pathname, href } = new URL(request.url)
    const response = pathname.startsWith('/_nuxt/') && !current.has(pathname) && await old.match(request)
    if (!response) continue
    await assets.put(href, response)
    await expiration.updateTimestamp(href)
  }
}
self.addEventListener('install', (event) => {
  // worth a try, never a reason to not install
  event.waitUntil(keepOldAssets().catch(() => undefined))
})

// static site: cache pages as visited, serve from cache when offline — and when
// neither network nor cache has it, fall back to /offline.html
router.registerRoute(new Route(
  // or plugins/offlinePages.client.ts asking to keep a page
  ({ request }) => request.mode === 'navigate' || request.headers.get('accept') === 'text/html',
  new NetworkFirst({
    cacheName: 'pages',
    // the cast: Workbox's own plugin types don't hold under this repo's
    // exactOptionalPropertyTypes
    plugins: [
      // cap the runtime cache so it can't grow unbounded (one entry per
      // navigated URL, query strings included)
      new ExpirationPlugin({ maxEntries: 50 }),
      // the manifest strips .html, so the precache key is extensionless
      new PrecacheFallbackPlugin({ fallbackURL: '/offline', precacheController })
    ] as WorkboxPlugin[]
  })
))

router.addFetchListener()
// CACHE_URLS messages from plugins/offlinePages.client.ts
router.addCacheListener()
