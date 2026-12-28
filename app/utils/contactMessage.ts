export interface ContactAnswers { name: string, email: string, message: string }

/** What the contact wizard sends, and the ways to send it: the visitor's mail
 * program, Gmail in the browser, or by hand from the clipboard. */
export function contactMessage(to: string, { name, email, message }: ContactAnswers) {
  const sender = name || 'anonymous visitor'
  const subject = `Hello from ${sender}`
  const body = `${message}\n\n— ${sender}${email ? ` (${email})` : ''}`
  const s = encodeURIComponent(subject)
  const b = encodeURIComponent(body)
  return {
    mailto: `mailto:${to}?subject=${s}&body=${b}`,
    gmail: `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to)}&su=${s}&body=${b}`,
    text: `To: ${to}\nSubject: ${subject}\n\n${body}`
  }
}
