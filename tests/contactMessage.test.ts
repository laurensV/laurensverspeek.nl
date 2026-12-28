import { describe, it, expect } from 'vitest'
import { contactMessage } from '~/utils/contactMessage'

describe('contactMessage', () => {
  it('says the same thing whichever way it is sent', () => {
    const { mailto, gmail, text } = contactMessage('me@example.com', {
      name: 'Ada & co', email: 'ada@example.com', message: 'Hi!\nSecond line?'
    })
    const body = 'Hi!\nSecond line?\n\n— Ada & co (ada@example.com)'
    expect(new URL(mailto).searchParams.get('body')).toBe(body)
    const params = new URL(gmail).searchParams
    expect([params.get('to'), params.get('su'), params.get('body')]).toEqual(['me@example.com', 'Hello from Ada & co', body])
    expect(text).toBe(`To: me@example.com\nSubject: Hello from Ada & co\n\n${body}`)
  })

  it('works without a name or an address', () => {
    expect(contactMessage('me@example.com', { name: '', email: '', message: 'x' }).text).toContain('— anonymous visitor')
  })
})
