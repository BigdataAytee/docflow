/**
 * What somebody actually said, so that nothing the model offers is taken on
 * its word (Rule #3). A price, a markup or a part number that is in none of
 * the messages, files or records it was given is one it made up.
 */
import { parseAmount } from '../../domain/money/parse'
import { fold } from '../requests/match'

const SMALL = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty',
]
const WORDS = new Map<string, number>([
  ...SMALL.map((word, value) => [word, value] as const),
  ...['thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety', 'hundred'].map((word, at) => [word, (at + 3) * 10] as const),
  ['a', 1], ['an', 1], ['half', 50], ['dozen', 12],
])
const TIMES: Readonly<Record<string, number>> = { k: 1_000, thousand: 1_000, m: 1_000_000, million: 1_000_000 }

const THOUSANDTHS = 1_000
/** `45 000` is one number, and so is `45 000,00`. */
const SPACED = /(?<![\d.,])\d{1,3}(?:[ \u00A0\u202F]\d{3})+(?:[.,]\d+)?(?![\d])/g
/** One run of digits, whatever is written against it: `N45,000/=`, `50%`, `45k`, `4pcs`. */
const ONE_NUMBER = /^[^\d]*(\d[\d.,]*?)[.,]?(?:\s?(k|m|thousand|million))?(?:[^\d]*)$/i

const UNITS = new Map(SMALL.map((word, value) => [word, value] as const))
const TENS = new Map(['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'].map((word, at) => [word, (at + 2) * 10] as const))
const BIG: Readonly<Record<string, number>> = { thousand: 1_000, k: 1_000, million: 1_000_000, m: 1_000_000 }

/** `one hundred and fifty thousand`, the way a price is spoken, or written down by whatever heard it. */
export function spokenNumbers(text: string): number[] {
  const found: number[] = []
  let whole = 0
  let part: number | null = null
  let before = ''
  const end = (): void => {
    if (whole + (part ?? 0) > 0) found.push(whole + (part ?? 0))
    whole = 0
    part = null
  }
  // Whole words only: `32A66` has no 32 in it. `twenty-five` is two of them.
  const tokens = text.toLowerCase().split(/\s+/).flatMap((word) => {
    const [, bare = '', stop = ''] = /^[₦$£€(]*(.*?)([.,;:!?)]*)$/.exec(word) ?? []
    return [...(/^[a-z]+-[a-z]+$/.test(bare) ? bare.split('-') : [bare]), ...(stop === '' ? [] : [stop])]
  })
  for (const token of tokens) {
    const unit = UNITS.get(token) ?? TENS.get(token) ?? (/^\d{1,3}(\.\d+)?$/.test(token) ? Number(token) : undefined)
    const big = BIG[token]
    if (big !== undefined && part !== null) {
      whole += Math.round(part * big)
      part = null
    } else if (token === 'hundred' && (part === null || part < 10)) part = (part ?? 1) * 100
    else if (token === 'half' && before === 'a' && part !== null) part += 0.5
    else if (unit !== undefined) {
      // `five two` is two numbers. `fifty two` and `hundred and two` are one each.
      const room = part === null ? 1_000 : part % 100 === 0 && part > 0 ? 100 : TENS.has(before) ? 10 : 0
      if (unit >= room) end()
      part = (part ?? 0) + unit
    } else if (token === 'a' && part === null && whole === 0) part = 1
    else if (!((token === 'and' || token === 'a') && (part !== null || whole > 0))) end()
    before = token
  }
  end()
  return found
}

/** Every number in some words, in thousandths, so 7.5 and 45,000 are both exact. */
export function numbersIn(text: string): Set<number> {
  const found = new Set<number>()
  const keep = (digits: string, times: number | undefined): void => {
    // Which mark is the decimal one is not known, so it is read both ways,
    // but three figures after the only one are always thousands.
    const only = /^\d{1,3}([.,])\d{3}$/.exec(digits)?.[1]
    for (const decimal of ['.', ','] as const) {
      if (decimal === only) continue
      const value = parseAmount(digits, { scale: THOUSANDTHS, decimal })
      if (value === null) continue
      found.add(value)
      if (times !== undefined) found.add(value * times)
    }
  }
  for (const [whole] of text.matchAll(SPACED)) keep(whole, undefined)
  // `2x45,000` is two of them. `32A66-10101` is a part number, and is none.
  const parts = text.split(/[\s@=;:()]+|(?<=\d)[x×*/](?=\d)/i)
  for (const [at, part] of parts.entries()) {
    const [, digits, times] = ONE_NUMBER.exec(part) ?? []
    if (digits !== undefined) keep(digits, TIMES[(times ?? parts[at + 1] ?? '').toLowerCase()])
  }
  for (const value of spokenNumbers(text)) found.add(Math.round(value * THOUSANDTHS))
  for (const word of text.toLowerCase().match(/\b[a-z]+\b/g) ?? []) {
    const value = WORDS.get(word)
    if (value !== undefined) found.add(value * THOUSANDTHS)
  }
  return found
}

/** Where one of these runs into the other, a number or a word is cut short. */
const sameKind = (a: string | undefined, b: string | undefined): boolean =>
  a !== undefined && b !== undefined && ((/\p{N}/u.test(a) && /\p{N}/u.test(b)) || (/\p{L}/u.test(a) && /\p{L}/u.test(b)))

/** A heap of words that can be asked whether something is in it. */
export class Said {
  private readonly numbers = new Set<number>()
  private readonly heard: { readonly text: string; readonly tight: string; readonly at: readonly number[] }[] = []

  /** Everything heard, to be heard again when a conversation is gone back to. */
  all(): string[] {
    return [...new Set(this.heard.map(({ text }) => text))]
  }

  add(text: string): void {
    for (const value of numbersIn(text)) this.numbers.add(value)
    const { tight, tightAt } = fold(text)
    this.heard.push({ text, tight, at: tightAt })
  }

  /** `45000`, `45,000.00` and `45k` are one number. */
  number(value: number): boolean {
    return this.numbers.has(Math.round(value * THOUSANDTHS))
  }

  /** A stretch of time however it was put: `21 days`, `three (3) weeks`, `a month`. */
  days(value: number): boolean {
    if (this.number(value)) return true
    return this.heard.some(({ text }) =>
      [...text.toLowerCase().matchAll(/(\d+|[a-z]+)[\s)-]*(week|month)s?\b/g)].some(([, many = '', of]) => {
        const count = /^\d/.test(many) ? Number(many) : (WORDS.get(many) ?? 0)
        return count > 0 && value === count * (of === 'week' ? 7 : 30)
      }),
    )
  }

  /** The parts of some words that carry a figure and that nobody said. */
  madeUp(text: string): string[] {
    return text.split(/[\s,;:()]+(?!\d{3}\b)|[\s;:()]+/).filter((word) => {
      if (!/\d/.test(word)) return false
      const values = [...numbersIn(word)]
      return values.length > 0 ? !values.some((value) => this.numbers.has(value)) : !this.words(word)
    })
  }

  /** A name as it was said, whatever order its words came in. */
  name(text: string): boolean {
    const words = text.split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 1)
    return this.words(text) || (words.length > 0 && words.every((word) => this.words(word)))
  }

  /** A place, or an address: on paper it runs over lines with other things beside them, so each part is looked for by itself. */
  place(text: string): boolean {
    const parts = text.split(/[,\n]/).filter((part) => fold(part).tight !== '')
    return parts.length > 0 && parts.every((part) => this.words(part))
  }

  /**
   * Spaces, dashes and capitals aside: a part number is written every way
   * there is. Whole ones only, since most of a part number is another part.
   */
  words(text: string): boolean {
    const { tight } = fold(text)
    if (tight === '') return false
    return this.heard.some((heard) => {
      for (let from = heard.tight.indexOf(tight); from !== -1; from = heard.tight.indexOf(tight, from + 1)) {
        const [start, end] = [heard.at[from] ?? 0, heard.at[from + tight.length - 1] ?? 0]
        if (!sameKind(heard.text[start - 1], heard.text[start]) && !sameKind(heard.text[end], heard.text[end + 1])) return true
      }
      return false
    })
  }
}
