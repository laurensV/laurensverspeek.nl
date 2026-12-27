/**
 * The date of a post, for people. Posts carry a day without a time, which
 * JavaScript reads as midnight UTC: shown in the visitor's own zone it would be
 * the day before everywhere west of London.
 */
export function formatPostDate(
  date: string,
  locale = 'en-GB',
  options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }
): string {
  const parsed = new Date(date)
  // an edited post's frontmatter is typed by hand — show it as it is when it is no date
  if (Number.isNaN(parsed.getTime())) return date
  // other spellings ("5 Jan 2026") are read in the visitor's own zone
  return parsed.toLocaleDateString(locale, /^\d{4}-\d{2}-\d{2}/.test(date) ? { ...options, timeZone: 'UTC' } : options)
}
