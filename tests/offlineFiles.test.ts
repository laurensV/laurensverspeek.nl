import { describe, expect, it } from 'vitest'
import { OFFLINE_FILES, offlineManifest, startAssets } from '../scripts/offline-files.mjs'

describe('offline files', () => {
  it('takes the scripts and styles a page starts with, not the ones it might need', () => {
    expect(startAssets(`
      <link rel="stylesheet" href="/_nuxt/entry.abc.css" crossorigin>
      <link rel="modulepreload" as="script" crossorigin href="/_nuxt/a1.js">
      <link rel="prefetch" as="script" crossorigin href="/_nuxt/later.js">
      <link rel="preload" as="fetch" href="/_payload.json">
      <script type="module" src="/_nuxt/a1.js" crossorigin></script>
      <script src="https://elsewhere.example/_nuxt/x.js"></script>
    `)).toEqual(['_nuxt/entry.abc.css', '_nuxt/a1.js', '_nuxt/a1.js'])
  })

  it('names the home page and the pages in folders', () => {
    expect(OFFLINE_FILES).toEqual(expect.arrayContaining(['index.html', '_payload.json', 'about/index.html', 'offline.html']))
  })

  it('lists the main payloads only, and copes with a build without pages', () => {
    const entry = (url: string) => ({ url, revision: 'a', size: 1 })
    const { manifest } = offlineManifest('/nowhere')(['about/_payload.json', 'changelog/_payload.json', 'offline.html'].map(entry))
    expect(manifest.map(({ url }) => url)).toEqual(['about/_payload.json', 'offline'])
  })
})
