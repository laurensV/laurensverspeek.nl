import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { formatPostDate } from '../app/utils/postDate'

describe('formatPostDate', () => {
  const zone = process.env.TZ
  beforeAll(() => { process.env.TZ = 'America/Los_Angeles' })
  afterAll(() => {
    if (zone === undefined) delete process.env.TZ
    else process.env.TZ = zone
  })

  it('shows the day of the post, also west of London', () => {
    expect(new Date('2026-07-14').getDate()).toBe(13) // what went wrong
    expect(formatPostDate('2026-07-14')).toBe('14 Jul 2026')
    expect(formatPostDate('2026-07-14T00:00:00.000Z')).toBe('14 Jul 2026')
  })

  it('reads other spellings in the visitor\'s own zone and leaves the rest alone', () => {
    expect(formatPostDate('5 Jan 2026')).toBe('5 Jan 2026')
    expect(formatPostDate('some day')).toBe('some day')
  })
})
