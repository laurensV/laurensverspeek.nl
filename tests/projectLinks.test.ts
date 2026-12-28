import { existsSync } from 'node:fs'
import { describe, it, expect } from 'vitest'
import { projects } from '~/data/projects'
import { siteLabel } from '~/utils/projectLinks'
import { imageSrcset } from '~/utils/imageSrcset'

describe('project links', () => {
  it('names what is behind the link', () => {
    expect(siteLabel({ url: 'https://nosana.io' })).toBe('visit site')
    expect(siteLabel({ url: 'https://github.com/laurensV/amos/blob/master/thesis.pdf' })).toBe('read paper')
    expect(siteLabel({ url: 'https://github.com/laurensV/Hangman/blob/master/README.md' })).toBe('read more')
  })
})

describe('project images', () => {
  it('exist in both sizes', () => {
    const images = projects.flatMap((project) => [project.thumbnail, project.thumbnailHover])
      .filter((src): src is string => !!src?.startsWith('/img/') && !/\.(webm|mp4)$/.test(src))
    expect(images.length).toBeGreaterThan(10)
    for (const src of images) {
      expect(src).toMatch(/\.webp$/)
      for (const part of imageSrcset(src).split(', ')) {
        const file = part.split(' ')[0]!
        expect(existsSync(`public${file}`), file).toBe(true)
      }
    }
  })
})
