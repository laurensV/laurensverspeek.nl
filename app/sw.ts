// The site's one service worker, built to /sw.js by @vite-pwa/nuxt (buildSW
// strategy, see `pwa` in nuxt.config.ts). Runs in a worker, not in the app:
// no Nuxt auto-imports or composables in here.
import { clientsClaim } from '@vite-pwa/workbox-swkit/core'
import type { WorkboxPlugin } from '@vite-pwa/workbox-swkit/core/types'
import { ExpirationPlugin } from '@vite-pwa/workbox-swkit/expiration'
import { cleanupOutdatedCaches, precacheAndRoute, PrecacheFallbackPlugin } from '@vite-pwa/workbox-swkit/precaching'
import { registerRoute } from '@vite-pwa/workbox-swkit/routing'
import { NetworkFirst } from '@vite-pwa/workbox-swkit/strategies'

declare const self: ServiceWorkerGlobalScope & {
  // replaced at build time by the list of precached files
  __WB_MANIFEST: { url: string, revision: string | null }[]
}

// lvOS Time Machine: must stay above every Workbox call, so its fetch listener
// runs before Workbox's. Dormant unless you're time-travelling, when it serves
// past builds of the site from jsDelivr (public/sw-timemachine.js).
importScripts('/sw-timemachine.js')

// registerType 'autoUpdate' only sets these two for generated workers; without
// them a new version would wait until every tab of the old one is closed
void self.skipWaiting()
clientsClaim()

precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()

// static site: cache pages as visited, serve from cache when offline — and when
// neither network nor cache has it, fall back to /offline.html
registerRoute(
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
      new PrecacheFallbackPlugin({ fallbackURL: '/offline' })
    ] as WorkboxPlugin[]
  })
)
