// Tells the service worker (app/sw.ts) which pages were opened, so that they open
// again without a connection. It sees most of it pass by itself, except for the
// first visit, which starts without a worker, and for pages opened through a link
// on the site, which never ask for their html.
export default defineNuxtPlugin((nuxtApp) => {
  if (!('serviceWorker' in navigator)) return

  const router = useRouter()
  const keep = async (urls: string[] = []) => {
    const page = [router.currentRoute.value.path, { headers: { accept: 'text/html' } }]
    const { active } = await navigator.serviceWorker.ready
    active?.postMessage({ type: 'CACHE_URLS', payload: { urlsToCache: [page, ...urls] } })
  }

  let first = true
  nuxtApp.hook('page:finish', () => {
    if (!first) void keep().catch(() => undefined)
    first = false
  })

  if (navigator.serviceWorker.controller) return
  void navigator.serviceWorker.ready.then(() => {
    const loaded = performance.getEntriesByType('resource').map(({ name }) => name)
    return keep(loaded.filter((url) => url.startsWith(`${location.origin}/`) && !/\.(webm|mp4)$/.test(url)))
  }).catch(() => undefined)
})
