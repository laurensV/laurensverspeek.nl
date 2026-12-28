// Which files of the build every visitor downloads in the background, so that the
// main pages open without a connection (pwa.buildSW in nuxt.config.ts).

import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

export const MAIN_PAGES = ['', 'about', 'projects', 'blog', 'contact', 'cv']

/** @param {string} page @param {string} file */
const inFolder = (page, file) => (page ? `${page}/${file}` : file)

const pageFiles = MAIN_PAGES.map((page) => inFolder(page, 'index.html'))

export const OFFLINE_FILES = [
  ...pageFiles,
  ...MAIN_PAGES.map((page) => inFolder(page, '_payload.json')),
  'offline.html',
  'favicon.{svg,ico}',
  'fonts/*-latin.woff2'
]

/**
 * The scripts and styles a page starts with. What it only might need later
 * (rel="prefetch": the terminal, the games, …) is left out.
 * @param {string} html
 */
export const startAssets = (html) => [...html.matchAll(/<(?:link|script)\b[^>]*>/g)]
  .map(([tag]) => tag)
  .filter((tag) => /^<script/.test(tag) || /rel="(?:modulepreload|stylesheet)"/.test(tag))
  .flatMap((tag) => /(?:href|src)="\/(_nuxt\/[^"]+\.(?:js|css))"/.exec(tag)?.[1] ?? [])

/**
 * The list for the service worker, as pwa.buildSW.manifestTransforms wants it. The
 * PWA module adds the payload of every page to the globs, so those are filtered.
 * @param {string} root the folder with the build
 */
export const offlineManifest = (root) =>
  /** @param {{ url: string, revision: string | null, size: number }[]} entries */
  (entries) => {
    const payloads = MAIN_PAGES.map((page) => inFolder(page, '_payload.json'))
    const files = new Map(entries
      .filter(({ url }) => !url.endsWith('_payload.json') || payloads.includes(url))
      // the addresses of pages have no .html
      .map((entry) => ({ ...entry, url: entry.url.replace(/(^|\/)index\.html$/, '').replace(/\.html$/, '') || '/' }))
      .map((entry) => [entry.url, entry]))
    // `nuxt build` makes no pages, only `nuxt generate` does
    const pages = pageFiles.filter((file) => entries.some(({ url }) => url === file))
    for (const url of pages.flatMap((file) => startAssets(readFileSync(join(root, file), 'utf8')))) {
      // the name holds a hash of the content, hence no revision
      files.set(url, { url, revision: null, size: statSync(join(root, url)).size })
    }
    return { manifest: [...files.values()], warnings: [] }
  }
