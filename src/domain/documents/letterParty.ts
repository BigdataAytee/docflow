/**
 * WHO A LETTER IS TO, read off what somebody wrote on it (owner, 29 Dec 2026).
 *
 * On a letterhead the name and address are typed straight on to the paper, and
 * being asked for them again on the first step is the same work twice. Read
 * carefully and never guessed at: where no line could be a name, none is given.
 */
export interface LetterParty {
  /** `The Procurement Manager`, `Attn: Stores`. */
  readonly attention: readonly string[]
  readonly name?: string
  readonly address: string
}

const COMPANY = /\b(?:ltd|limited|plc|llc|inc|company|co|enterprises?|ventures|nigeria|nig|industries|group|mills|&)\b|&/i
const POST = /^(?:to|the|attn|attention|dear)\b.*\b(?:manager|accountant|director|officer|head|secretary|buyer|engineer|storekeeper|stores|department|dept|md|ceo|sir|madam)\b|^(?:to|attn|attention|dear sir|dear madam)\s*[:,.]?(?:\s|$)|^(?:the\s+)?(?:\w+\s+){0,2}(?:manager|accountant|director|officer|secretary|storekeeper|department)[,.:]?$/i
const PLACE = /^(?:\d|no\.?\s*\d|plot\b|block\b|km\b|p\.?\s?o\.?\s?box|off\b)|\b(?:street|road|rd|avenue|ave|crescent|lane|expressway|highway|estate|close|state)\b/i
const FORM = /^(?:ltd|limited|plc|llc|inc)\b/i

const tidy = (line: string): string => line.trim().replace(/[,;:]+$/, '').trim()
export const sameName = (a: string, b: string): boolean => tidy(a).replace(/\.$/, '').toLocaleLowerCase() === tidy(b).replace(/\.$/, '').toLocaleLowerCase() && tidy(a) !== ''

/** `The Procurement Manager` is who opens it, and no name of a business. */
export const isPost = (line: string): boolean => POST.test(line.trim()) && !COMPANY.test(line)

/** `known` are the names in the book: one of those on a line of its own is who it is, wherever it stands. */
export function partyOn(text: string | undefined, known: readonly string[] = []): LetterParty {
  const lines = (text ?? '').split('\n').map((line) => line.trim()).filter((line) => line !== '')
  const at = lines.findIndex((line) => known.some((name) => sameName(name, line)))
  if (at >= 0) return { attention: lines.slice(0, at), name: tidy(lines[at] ?? ''), address: lines.slice(at + 1).join('\n') }

  let first = 0
  while (first < lines.length && isPost(lines[first] ?? '')) first += 1
  const attention = lines.slice(0, first)
  const [line = '', ...under] = lines.slice(first)
  // `Okoro & Sons, 12 Allen Avenue, Ikeja`, all on one line.
  const cut = line.indexOf(',')
  const after = cut < 0 ? '' : line.slice(cut + 1).trim()
  const [name, rest] = after === '' || FORM.test(after) ? [tidy(line), ''] : [tidy(line.slice(0, cut)), after]
  const isName = /\p{L}{2}/u.test(name) && (COMPANY.test(name) || !PLACE.test(name))
  return isName ? { attention, name, address: [rest, ...under].filter((each) => each !== '').join('\n') } : { attention, address: [line, ...under].filter((each) => each !== '').join('\n') }
}

/** The same letter with this name on it: what was written stays, and is not asked for again. */
export function namedOn(text: string, name: string): string {
  const { attention, address } = partyOn(text, [name])
  return [...attention.filter((each) => !sameName(each, name)), name, address].filter((each) => each !== '').join('\n')
}
