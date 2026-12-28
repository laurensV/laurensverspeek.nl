// Rasterize the branded OG cards to PNG. Social platforms (X, LinkedIn, Slack,
// Discord, Facebook) refuse SVG for og:image/twitter:image, so every share
// link would otherwise show no preview card. Runs as a scripts/postgenerate.mjs
// step after `nuxt generate` (one shared browser boot), rendering each
// generated SVG in headless chromium (with the real webfonts) and
// screenshotting it to a same-named .png alongside.

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ogDir = fileURLToPath(new URL('../.output/public/og', import.meta.url))

// the site's own fonts, inlined: a page made with setContent may not fetch them
/** @param {string} family @param {string} file */
const fontFace = (family, file) => {
  const data = readFileSync(new URL(`../public/fonts/${file}`, import.meta.url)).toString('base64')
  return `@font-face{font-family:"${family}";font-weight:100 900;src:url(data:font/woff2;base64,${data}) format("woff2")}`
}
const FONTS = fontFace('Inter', 'inter-latin.woff2') + fontFace('JetBrains Mono', 'jetbrains-mono-latin.woff2')

/** @param {{ browser: import('@playwright/test').Browser }} ctx */
export const rasterizeOgCards = async ({ browser }) => {
  let svgs
  try {
    svgs = readdirSync(ogDir).filter((file) => file.endsWith('.svg'))
  } catch {
    console.warn('[og-png] no og/ directory in the build output — skipping')
    return
  }
  if (!svgs.length) {
    console.warn('[og-png] no SVG cards found — skipping')
    return
  }

  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } })

  let count = 0
  for (const svg of svgs) {
    const markup = readFileSync(join(ogDir, svg), 'utf8')
    // inline the SVG in a page that loads the site's webfonts, so the text
    // rasterizes in Inter / JetBrains Mono rather than a fallback
    await page.setContent(
      `<!doctype html><html><head><meta charset="utf-8">`
      + `<style>${FONTS}</style></head>`
      + `<body style="margin:0">${markup}</body></html>`,
      { waitUntil: 'load' }
    )
    await page.evaluate(() => document.fonts.ready)
    const el = await page.$('svg')
    if (!el) continue
    await el.screenshot({ path: join(ogDir, svg.replace(/\.svg$/, '.png')) })
    count++
  }

  await page.close()
  console.log(`[og-png] rasterized ${count} OG card${count === 1 ? '' : 's'} to PNG`)
}
