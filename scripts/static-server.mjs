// One static file server for the generated site, shared by the E2E server
// (serve-static.mjs) and the resume PDF step (generate-resume.mjs). Serves a
// directory with GitHub Pages' clean-URL behavior and a 200.html SPA fallback.

import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { join, extname } from 'node:path'

// keep in sync with TM_TYPES in public/sw-timemachine.js —
// tests/staticServerTypes.test.ts asserts the two maps can't drift
/** @type {Record<string, string>} */
export const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.map': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml',
  '.pdf': 'application/pdf',
  '.vcf': 'text/vcard; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  // without this the SQLite content engine can't streaming-compile and falls
  // back to slower ArrayBuffer instantiation on every e2e run
  '.wasm': 'application/wasm',
  // the build ships these (PWA manifest, project hover videos) — they were
  // served as application/octet-stream in e2e/local runs
  '.webmanifest': 'application/manifest+json',
  '.webm': 'video/webm',
  '.mp4': 'video/mp4'
}

/** @param {string} path @returns {Promise<string | null>} */
const tryFile = async (path) => {
  try {
    const s = await stat(path)
    if (s.isFile()) return path
  } catch { /* not found */ }
  return null
}

/** @param {string} root the directory to serve */
export function createStaticServer(root) {
  return createServer(async (req, res) => {
    let url
    try {
      url = decodeURIComponent((req.url ?? '/').split('?')[0])
    } catch { // '/%E0%A4%A' is not a path; answer it instead of stopping the server
      res.statusCode = 400
      res.end('bad request')
      return
    }
    const candidate = join(root, url)

    // the same order as GitHub Pages: the file itself, then `<path>.html`, then a
    // redirect to the folder. Only a path with a slash gets the folder's index.html.
    // Anything else falls back to the 200.html SPA shell.
    let file = await tryFile(url.endsWith('/') ? join(candidate, 'index.html') : candidate)
    if (!file && !url.endsWith('/')) {
      file = await tryFile(`${candidate}.html`)
      if (!file && await tryFile(join(candidate, 'index.html'))) {
        const [path = '', query] = (req.url ?? '/').split('?')
        res.statusCode = 301
        // one slash at the start: //host would be another site
        res.setHeader('location', `${path.replace(/^\/+/, '/')}/${query ? `?${query}` : ''}`)
        res.end()
        return
      }
    }
    if (!file) file = join(root, '200.html')

    try {
      const body = await readFile(file)
      res.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream')
      res.end(body)
    } catch {
      res.statusCode = 404
      res.end('not found')
    }
  })
}
