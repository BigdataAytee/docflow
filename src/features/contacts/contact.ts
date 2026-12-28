/**
 * SOMEBODY'S DETAILS, HOWEVER THEY CAME (owner, 28 Dec 2026): a contact file, a
 * business card, the foot of an email, words copied out of a message. Only what
 * is there: what could not be found is blank, and nothing stands in for it.
 */
export interface Contact {
  readonly name?: string
  readonly company?: string
  /** Every number given, with commas between. */
  readonly phone?: string
  readonly email?: string
  readonly address?: string
  /** What they do there. */
  readonly role?: string
}

export const FIELDS = ['name', 'company', 'phone', 'email', 'address', 'role'] as const
const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/
const PHONE = /(?:\+|\b)\d[\d\s().-]{7,}\d\b/g
const digits = (text: string): string => text.replace(/\D/g, '')
const phonesIn = (text: string): string[] => (text.match(PHONE) ?? []).map((each) => each.trim()).filter((each) => digits(each).length >= 9 && digits(each).length <= 15)

/** What was found of it, without the blanks. */
export function tidy(found: { readonly [K in (typeof FIELDS)[number]]?: string | undefined }): Contact {
  return Object.fromEntries(FIELDS.flatMap((field) => {
    const value = found[field]?.replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim() ?? ''
    return value === '' ? [] : [[field, value]]
  }))
}
/** Enough to be somebody: who, and a way to reach them. */
export const isSomebody = ({ name, company, phone, email }: Contact): boolean => (name ?? company) !== undefined && (phone ?? email) !== undefined

// --- A contact file -----------------------------------------------------------

export const isContactFile = (text: string): boolean => /^\s*BEGIN:VCARD/i.test(text)

const unquoted = (text: string): string =>
  new TextDecoder().decode(Uint8Array.from((text.match(/=[0-9A-F]{2}|[\s\S]/gi) ?? []).flatMap((each) => (each.length === 3 ? [Number.parseInt(each.slice(1), 16)] : [...new TextEncoder().encode(each)]))))
const plain = (text: string): string => text.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1').trim()

/** Each person in it, as phones and email programs write them. */
export function fromContactFile(text: string): Contact[] {
  const whole = text.replace(/\r\n?/g, '\n').replace(/=\n/g, '').replace(/\n[ \t]/g, '')
  return whole.split(/BEGIN:VCARD/i).slice(1).map((card) => {
    const all = new Map<string, string[]>()
    for (const line of card.split('\n')) {
      const [, label = '', value = ''] = /^(?:[\w-]+\.)?([^:]+):(.*)$/.exec(line) ?? []
      const [name = '', ...how] = label.toUpperCase().split(';')
      if (name === '' || value.trim() === '') continue
      const said = how.some((each) => each.includes('QUOTED-PRINTABLE')) ? unquoted(value) : value
      all.set(name, [...(all.get(name) ?? []), said])
    }
    const parts = (name: string): string[] => (all.get(name)?.[0] ?? '').split(/(?<!\\);/).map(plain)
    const [last = '', first = ''] = parts('N')
    const numbers = [...new Set((all.get('TEL') ?? []).map((each) => plain(each).replace(/^tel:/i, '')))]
    return tidy({
      name: plain(all.get('FN')?.[0] ?? '') || [first, last].join(' '),
      company: parts('ORG')[0],
      phone: numbers.join(', '),
      email: plain(all.get('EMAIL')?.[0] ?? ''),
      address: parts('ADR').filter((each) => each !== '').join(', '),
      role: plain((all.get('TITLE') ?? all.get('ROLE'))?.[0] ?? ''),
    })
  }).filter((each) => Object.keys(each).length > 0)
}

// --- Words --------------------------------------------------------------------

/** "Save this contact:" and the like, which is about it and not part of it. */
const TOLD = /^\W*(please |pls |kindly )?(save|add|keep|store|create)\b[^\n:]{0,40}\b(contact|customer|number|details|person|card)s?\b( (to|in|on|for) (my |the )?(customers|contacts|book))?\W*/i
const COMPANY = /\b(ltd|limited|plc|inc|llc|gmbh|enterprises?|ventures|company|co\.|nig(eria)?\b.*|industries|group|services|motors|stores|construction|engineering|logistics|holdings|farms?|foods?|hotels?|schools?|bank|mills?)\b/i
const PLACE = /\b(road|rd|street|st|avenue|ave|close|crescent|estate|lane|drive|way|plot|floor|suite|block|highway|expressway|layout|p\.?\s?o\.? ?box|lagos|abuja|ikeja|apapa|kano|port harcourt|ibadan|state|nigeria)\b/i
const ROLE = /\b(manager|director|officer|engineer|buyer|procurement|purchasing|sales|accountant|secretary|supervisor|coordinator|executive|assistant|head of|chief|president|founder|owner|ceo|md|cfo|coo|consultant|technician|partner|representative)\b/i
const LABEL = /^(name|company|firm|tel(ephone)?|phone|mobile|cell|gsm|whatsapp|e-?mail|address|office|role|title|position|contact)( ?(no|number|person))?\.?\s*[:\-–]\s*/i
const MOST = 700
const LONG_LINE = 14

const bare = (text: string): string => text.replace(TOLD, '').trim()
const named = (line: string): boolean => /\p{L}{2}/u.test(line) && !/\d|@|www\.|https?:/i.test(line)
/** Each line without the numbers and addresses in it, and without what it calls itself. */
const rest = (text: string): string[] =>
  text.split(/\n|\s\|\s|\s•\s/).map((line) => line.replace(LABEL, '').replace(new RegExp(EMAIL, 'g'), '').replace(PHONE, '').replace(/^[\s,;:|–-]+|[\s,;:|–-]+$/g, '').replace(LABEL, '')).filter((line) => /\p{L}{2}/u.test(line))

/**
 * The words of a contact, when they are that and nothing else. `loose` is
 * something copied in, which a single line may be; typed, one line with a
 * number in it is as often something said about somebody.
 */
export function contactWords(text: string, loose = false): string | null {
  const isTold = TOLD.test(text)
  const words = bare(text.replace(/\r\n?/g, '\n'))
  const lines = words.split('\n').filter((line) => line.trim() !== '')
  if (words.length > MOST || lines.length === 0 || lines.length > 16) return null
  if (phonesIn(words).length === 0 && !EMAIL.test(words)) return null
  // A sentence is something being said; only an address runs this long.
  if (lines.some((line) => (line.split(/\s+/).length > LONG_LINE && !PLACE.test(line)) || /[?]|\b(please|kindly|called|call me|we need|i need|owes?|paid|send|make|invoice|quot(e|ation)|receipt|waybill)\b/i.test(line))) return null
  if (!isTold && !loose && lines.length < 2) return null
  return rest(words).some(named) ? words : null
}

/** As this device makes it out, for when nobody better can be asked. Only what is certain by its shape. */
export function guessed(words: string): Contact {
  const lines = rest(words)
  const company = lines.find((line) => COMPANY.test(line) && !PLACE.test(line) && !ROLE.test(line)) ?? lines.find((line) => named(line) && COMPANY.test(line))
  const role = lines.find((line) => line !== company && ROLE.test(line) && named(line) && line.split(/\s+/).length <= 6)
  const name = lines.find((line) => line !== company && line !== role && named(line) && !PLACE.test(line) && line.split(/\s+/).length <= 5)
  const address = lines.filter((line) => line !== company && line !== role && line !== name && PLACE.test(line)).join(', ')
  return tidy({ name, company, role, address, phone: [...new Set(phonesIn(words))].join(', '), email: EMAIL.exec(words)?.[0] })
}

const wordsIn = (text: string): string[] => text.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
/** Whatever of it is not in the words it was read from is left out. */
export function heldTo(found: Contact, text: string): Contact {
  const there = new Set(wordsIn(text))
  const numbers = digits(text)
  return tidy({
    ...Object.fromEntries((['name', 'company', 'address', 'role'] as const).map((field) => [field, wordsIn(found[field] ?? '').every((word) => there.has(word)) ? found[field] : undefined])),
    phone: (found.phone ?? '').split(/[,;/]/).filter((each) => digits(each).length >= 7 && numbers.includes(digits(each))).map((each) => each.trim()).join(', '),
    email: found.email !== undefined && text.toLocaleLowerCase().includes(found.email.toLocaleLowerCase()) ? found.email : undefined,
  })
}
