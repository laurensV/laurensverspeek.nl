import { describe, it, expect } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { AddressInfo } from 'node:net'
import { TYPES, createStaticServer } from '../scripts/static-server.mjs'

// the e2e static server and the time-machine service worker each keep an
// extension→MIME map; they drifted once (webm/mp4/webmanifest missing from the
// server, so the PWA manifest and project videos shipped as octet-stream in
// e2e runs) — this pins the two together and the must-serve set

const swSource = readFileSync(
  fileURLToPath(new URL('../public/sw-timemachine.js', import.meta.url)),
  'utf8'
)

const tmTypes = (): Record<string, string> => {
  const block = /const TM_TYPES = \{([\s\S]*?)\}/.exec(swSource)?.[1] ?? ''
  const map: Record<string, string> = {}
  for (const [, ext, type] of block.matchAll(/^\s*(\w+): '([^']+)'/gm)) {
    map[ext!] = type!
  }
  return map
}

describe('static-server', () => {
  it('answers a malformed url and keeps running', async () => {
    const server = createStaticServer(fileURLToPath(new URL('../public', import.meta.url)))
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
    try {
      expect((await fetch(`${base}/%E0%A4%A`)).status).toBe(400)
      expect((await fetch(`${base}/robots.txt`)).status).toBe(200)
    } finally {
      server.close()
    }
  })

  it('resolves pages in the order GitHub Pages does', async () => {
    const root = mkdtempSync(join(tmpdir(), 'static-server-'))
    mkdirSync(join(root, 'both'))
    mkdirSync(join(root, 'folder'))
    writeFileSync(join(root, 'both.html'), 'both.html')
    writeFileSync(join(root, 'both/index.html'), 'both/index.html')
    writeFileSync(join(root, 'folder/index.html'), 'folder/index.html')
    writeFileSync(join(root, '200.html'), 'shell')
    const server = createStaticServer(root)
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
    const text = async (path: string) => (await fetch(`${base}${path}`)).text()
    try {
      expect(await text('/both')).toBe('both.html')
      expect(await text('/both/')).toBe('both/index.html')
      const redirect = await fetch(`${base}/folder?tag=vue`, { redirect: 'manual' })
      expect(redirect.status).toBe(301)
      expect(redirect.headers.get('location')).toBe('/folder/?tag=vue')
      expect(await text('/folder/')).toBe('folder/index.html')
      expect(await text('/missing')).toBe('shell')
    } finally {
      server.close()
      rmSync(root, { recursive: true })
    }
  })
})

describe('static-server / sw-timemachine MIME maps', () => {
  it('the static server covers every extension the service worker knows', () => {
    const tm = tmTypes()
    expect(Object.keys(tm).length).toBeGreaterThan(15)
    for (const ext of Object.keys(tm)) {
      expect(TYPES[`.${ext}`], `.${ext} missing from static-server TYPES`).toBeDefined()
    }
  })

  it('both maps agree on the types the build actually ships', () => {
    const tm = tmTypes()
    for (const ext of ['webmanifest', 'webm', 'mp4', 'wasm', 'woff2', 'png', 'svg', 'html']) {
      expect(TYPES[`.${ext}`], `.${ext} missing from static-server TYPES`).toBeDefined()
      expect(tm[ext], `${ext} missing from TM_TYPES`).toBeDefined()
      // charset suffixes may differ; the base MIME type must match
      expect(TYPES[`.${ext}`]!.split(';')[0]).toBe(tm[ext]!.split(';')[0])
    }
  })
})
