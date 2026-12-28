// GitHub Pages answers /about with a redirect to /about/ when the page is only a
// folder with an index.html, while the canonical links, the sitemap and the feed
// all name /about. So every about/index.html also gets a copy as about.html, which
// is served at /about directly; the folder stays, because /about/ would be a 404
// without it. Not nitro's autoSubfolderIndex: false: that drops the folders, and
// @vite-pwa/nuxt then precaches blog/some-post.html under the address /blog.
// Runs after the build, so the service worker's precache list has each page once.

import { copyFile, glob } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../.output/public', import.meta.url))

let count = 0
for await (const page of glob('**/index.html', { cwd: root })) {
  if (page === 'index.html') continue
  await copyFile(join(root, page), join(root, `${dirname(page)}.html`))
  count++
}
// nothing to copy means the build changed shape: better a failed build than
// a site where every address redirects again
if (!count) throw new Error(`no pages found in ${root}`)
console.log(`[flat-pages] ${count} pages also written as <page>.html`)
