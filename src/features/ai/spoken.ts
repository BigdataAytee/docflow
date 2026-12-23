/**
 * What was said, written the way somebody would have typed it.
 *
 * "Twenty five lengths of iron rod at seven thousand five hundred naira" is a
 * line of an order, and the reader of typed orders looks for figures. Nothing
 * is worked out here: words that ARE a number become its digits, and anything
 * that is not plainly one is left exactly as it was heard.
 */

const UNITS: Readonly<Record<string, number>> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60,
  seventy: 70, eighty: 80, ninety: 90,
}
const SCALES: Readonly<Record<string, number>> = { thousand: 1_000, million: 1_000_000 }
const isNumber = (word: string): boolean => word in UNITS || word in SCALES || word === 'hundred'

/** Digits a scale word can follow: "5 thousand", "1.5 million". */
const FIGURE = /^\d+(?:\.\d+)?$/

function valueOf(words: readonly string[]): number | null {
  let total = 0
  let part = 0
  let last = Infinity
  for (const word of words) {
    if (word === 'and') continue
    if (FIGURE.test(word)) part += Number(word)
    else if (word === 'hundred') part = (part === 0 ? 1 : part) * 100
    else if (word in SCALES) {
      total += (part === 0 ? 1 : part) * (SCALES[word] ?? 1)
      part = 0
    } else {
      const unit = UNITS[word] ?? 0
      // "Five ten" is two numbers, not fifteen. Whoever said it will see it.
      if (part % 100 !== 0 && !(part % 10 === 0 && part % 100 >= 20 && unit < 10)) return null
      part += unit
    }
    last = part
  }
  return last === Infinity ? null : total + part
}

export function asTyped(heard: string): string {
  const pieces = heard.replace(/(\d),(?=\d{3}\b)/g, '$1').split(/(\s+|[-–](?=\D))/)
  const out: string[] = []
  for (let at = 0; at < pieces.length; ) {
    const run: string[] = []
    let end = at
    let tail = ''
    for (let next = at; next < pieces.length && tail === ''; next += 2) {
      const [, word = '', rest = ''] = /^([\p{L}\d.]*?)(\.?[^\p{L}\d.]*)$/u.exec(pieces[next] ?? '') ?? []
      const low = word.toLowerCase()
      const follows = FIGURE.test(low)
        ? run.length === 0 && ((pieces[next + 2] ?? '').toLowerCase().replace(/\W/g, '') in SCALES || pieces[next + 2]?.toLowerCase() === 'hundred')
        : isNumber(low) || (low === 'and' && run.some((w) => w === 'hundred' || w in SCALES) && isNumber((pieces[next + 2] ?? '').toLowerCase().replace(/\W/g, '')))
      if (!follows) break
      run.push(low)
      end = next + 1
      tail = rest
    }
    const value = run.length === 0 ? null : valueOf(run)
    if (value === null) {
      const stop = Math.max(end, at + 1)
      out.push(...pieces.slice(at, stop))
      at = stop
    } else {
      out.push(String(value), tail)
      at = end
    }
  }
  return out
    .join('')
    // "Fifty cartons at 9,200 naira each": the money's name is not an item.
    .replace(/(\d)\s+(?:naira|cedis?|shillings?|rand|pounds?|dollars?|euros?)\b/gi, '$1')
    // A pause is not always heard as a comma, and a name has no figure in it.
    .replace(/\b(for\s+[^\d,.;\n]+?)\s+(?=\d+\s)/gi, '$1, ')
    .replace(/(\d)\s+and\s+(?=\d)/gi, '$1, ')
}
