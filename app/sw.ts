// The site's one service worker, built to /sw.js by @vite-pwa/nuxt (buildSW
// strategy, see `pwa` in nuxt.config.ts). Runs in a worker, not in the app:
// no Nuxt auto-imports or composables in here.
import { clientsClaim } from '@vite-pwa/workbox-swkit/core'
import type { WorkboxPlugin } from '@vite-pwa/workbox-swkit/core/types'
import { ExpirationPlugin } from '@vite-pwa/workbox-swkit/expiration'
import { cleanupOutdatedCaches, PrecacheController, PrecacheFallbackPlugin, PrecacheRoute } from '@vite-pwa/workbox-swkit/precaching'
import { Route, Router } from '@vite-pwa/workbox-swkit/routing'
import { NetworkFirst } from '@vite-pwa/workbox-swkit/strategies'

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

const precacheController = new PrecacheController()
precacheController.precache(self.__WB_MANIFEST)
router.registerRoute(new PrecacheRoute(precacheController, {
  // these change what a page shows, not which page it is: a filtered blog list,
  // a shared link and a campaign link all have to open offline
  ignoreURLParametersMatching: [/^utm_/, /^fbclid$/, /^tag$/, /^share-/]
}))
cleanupOutdatedCaches()

// what pages fetch as data (their payload, the git history, the list of deploys)
// is too much to download up front: keep what was used
router.registerRoute(new Route(
  ({ url, sameOrigin }) => sameOrigin && url.pathname.endsWith('.json'),
  new NetworkFirst({
    cacheName: 'data',
    plugins: [new ExpirationPlugin({ maxEntries: 50 })] as WorkboxPlugin[]
  })
))

// static site: cache pages as visited, serve from cache when offline — and when
// neither network nor cache has it, fall back to /offline.html
router.registerRoute(new Route(
  ({ request }) => request.mode === 'navigate',
  new NetworkFirst({
    cacheName: 'pages',
    // the cast: Workbox's own plugin types don't hold under this repo's
    // exactOptionalPropertyTypes
    plugins: [
      // cap the runtime cache so it can't grow unbounded (one entry per
      // navigated URL, query strings included) — the whole site is precached
      // anyway, this is just a ceiling on the runtime layer
      new ExpirationPlugin({ maxEntries: 50 }),
      // the manifest strips .html, so the precache key is extensionless
      new PrecacheFallbackPlugin({ fallbackURL: '/offline', precacheController })
    ] as WorkboxPlugin[]
  })
))

router.addFetchListener()
