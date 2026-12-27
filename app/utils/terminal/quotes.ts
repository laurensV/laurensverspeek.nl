// The one place that decides what quotes mean on a terminal command line, so
// chains, pipes, redirects and arguments can never disagree about it. Pure.

/** Mask values: a bare character, a quote mark itself, or quoted content. */
export const BARE = 0
const DELIMITER = 1
const QUOTED = 2

/**
 * Classify every character of a line. A quote mark only opens a quoted run at
 * the start of a word (or after `=`, for `alias g='git log'`) and only when a
 * matching one follows, so the apostrophes in `cowsay it's a dog's life` stay
 * plain text instead of swallowing the rest of the line.
 */
export function quoteMask(input: string): Uint8Array {
  const mask = new Uint8Array(input.length)
  const last = { '"': input.lastIndexOf('"'), "'": input.lastIndexOf("'") }
  let i = 0
  while (i < input.length) {
    const ch = input[i]!
    if ((ch === '"' || ch === "'") && last[ch] > i && (i === 0 || mask[i - 1] === DELIMITER || /[\s=|;&>]/.test(input[i - 1]!))) {
      const close = input.indexOf(ch, i + 1)
      mask[i] = DELIMITER
      mask.fill(QUOTED, i + 1, close)
      mask[close] = DELIMITER
      i = close + 1
      continue
    }
    i++
  }
  return mask
}

/** Split into words on unquoted whitespace, with the quote marks removed. */
export function tokenize(input: string): string[] {
  const mask = quoteMask(input)
  const words: string[] = []
  let word: string | null = null
  for (let i = 0; i < input.length; i++) {
    if (mask[i] === DELIMITER) {
      word ??= '' // "" is a real, empty argument
    } else if (mask[i] === BARE && /\s/.test(input[i]!)) {
      if (word !== null) words.push(word)
      word = null
    } else {
      word = (word ?? '') + input[i]!
    }
  }
  if (word !== null) words.push(word)
  return words
}
