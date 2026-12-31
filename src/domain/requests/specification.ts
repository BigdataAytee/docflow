/**
 * WHAT A SPECIFICATION IS A SPECIFICATION OF. A buyer's system writes
 * `CHARGER,BATTERY; TYPE LI-ION, POWER SUPPLY 48 V, 350 A OUTPUT, DIMENSION…; P/N: …`
 * and a trader writes "Li-ion battery charger 48V 350A". The kind, the thing, and
 * the one or two figures it is bought by, in the buyer's own words; what it
 * measures, is made of and is packed in only where nothing else tells it from another.
 */
import { labelledIn } from './partNumber'

/** Bought by its size or its colour, whatever number it has. */
export const BY_SIZE = /\b(?:tyres?|tires?|tubes?|cables?|wires?|bolts?|nuts?|screws?|washers?|pipes?|hoses?|rods?|plates?|sheets?|bars?|beams?|studs?|chains?|ropes?|belts?|bulbs?|lamps?|drums?|paints?|inks?|toners?|tapes?|gloves?|boots?|helmets?|coveralls?|overalls|cloth|paper|valves?|elbows?|flanges?|fittings?|gaskets?|o-?rings?|seals?|bearings?)\b/i

const LABELS =
  'type|application|material|dimensions?|dims?|weight|colou?r|finish|standard|specifications?|package|packing|pattern|manufacturer|model|reference|drawing|serial|nominal|overall|outside|inside|inner|outer|commercial|size|bore|diameter|length|width|height|thickness|depth|thread|connection|end|mounting|enclosure|frequency|phase|speed|efficiency|insulation|maximum|minimum|temperature|pressure|flow|head|media|special|basic|electrical|prime|potential|voltage|current|power|rating|capacity|quantity|condition|warranty|origin|grade|class|rim|tire|tyre'
const LABELLED = new RegExp(`^(?:${LABELS})\\b`, 'i')
/** A size it is asked for by, and not what it happens to measure. */
const SIZE = /^(?:(?:commercial|nominal|pipe|bore|thread|cable|tyre|tire|connection|valve)\s+)?size\s*[:=]?\s*(.+)$/i
const MEASURES = /^(?:(?:overall|outside|inside|inner|outer|nominal)\s+)?(?:dimensions?|dims?|diameter|bore|length|thickness)\b\s*[:=]?\s*(.+)$/i
const KIND = /^type\s*[:=]?\s+(.+)$/i
const MADE_OF = /^(?:body\s+|basic\s+)?material\s*[:=]?\s+(.+)$/i
const FOR = /^(?:application|for)\s*[:=]?\s+(?:for\s+)?(.+)$/i
const MODEL = /^model(?:\s*(?:no\b\.?|number))?[\s.:#-]*(\S*\d\S*)$/i
const VOLTS = /(?<![\w.-])(\d+(?:[.,/-]\d+)*)\s*(v(?:ac|dc)?|volts?)\b/i
const POWER = /(?<![\w.-])(\d+(?:[.,]\d+)?)\s*(kva|kw|hp|watts?|w)\b/i
const AMPS = /(?<![\w.-])(\d+(?:[.,]\d+)?)\s*(ah|amps?|a)\b/i
/** How much it holds or lifts. */
const HOLDS = /^(?:(?:load|lifting|nominal|rated)\s+)?capacity\s*[:=]?\s+(.+)$/i
const COLOUR = /^(?:colou?r\b.*|(?:black|white|red|blue|green|yellow|orange|gr[ae]y|silver|brown|purple|pink))$/i

const tidy = (words: string): string => words.replace(/\s+/g, ' ').replace(/^[\s,;:.–-]+|[\s,;:.–-]+$/g, '')
const calm = (words: string): string => {
  const said = tidy(words)
  // All in capitals is how a system writes it, and nobody reads that way. A code stays as it is, and so do two letters: SS, PVC.
  const quiet = said === said.toUpperCase() ? said.replace(/\S+/g, (word) => (/\d/.test(word) || /^[A-Z]{2}$/.test(word) || /^(?:PVC|HSS|LED|UPVC|HDPE|PTFE|NBR)$/.test(word) ? word : word.toLowerCase())) : said
  return quiet.charAt(0).toUpperCase() + quiet.slice(1)
}
const lower = (words: string): string => (words === words.toUpperCase() ? calm(words).replace(/^./, (first) => first.toLowerCase()) : words)
/** `48 V` is written 48V. */
const figure = (fact: string, of: RegExp): string => {
  const [, many = '', unit = ''] = of.exec(fact) ?? []
  return many === '' ? '' : `${many}${unit.replace(/^v(?:olts?)?$/i, 'V').replace(/^(?:amps?|a)$/i, 'A').replace(/^(?:watts?|w)$/i, 'W').replace(/^kw$/i, 'kW').replace(/^kva$/i, 'kVA').replace(/^ah$/i, 'Ah')}`
}
const partsOf = (words: string): string[] => words.split(/[;\n]|,(?!\d{3}\b)|\s[–—-]\s/).map(tidy).filter((part) => part !== '')

/** Whether it is one: headed as a buyer's system heads it, or with several facts under their names. */
export function isSpecification(words: string): boolean {
  const facts = partsOf(words).slice(1)
  return (words.includes(';') && facts.length > 0) || facts.filter((fact) => LABELLED.test(fact)).length > 1
}

/** Everything but the numbers it is known by, and who made it, which is written after them. */
function withoutNumbers(words: string): { readonly before: string; readonly after: string } {
  const said = labelledIn(words)
  const [first] = said
  if (first === undefined) return { before: words, after: '' }
  let after = ''
  said.forEach(({ to }, at) => {
    const until = said[at + 1]?.from ?? words.length
    const rest = words.slice(to, until)
    const stop = rest.search(/[,;\n]|\.\s/)
    after += stop < 0 ? '' : `;${rest.slice(stop + 1)}`
  })
  return { before: words.slice(0, first.from).replace(/[\s,;:(-]+$/, ''), after }
}

/** `Li-ion battery charger 48V 350A`, or undefined where nothing in it says what it is. */
export function specified(words: string, hasPart: boolean): string | undefined {
  const { before, after } = withoutNumbers(words)
  const [top = '', ...under] = before.split(';')
  const [noun = '', ...beside] = partsOf(top)
  if (!/\p{L}{2}/u.test(noun)) return undefined
  const isPlain = (part: string): boolean => !/\d/.test(part) && !LABELLED.test(part) && !FOR.test(part) && !COLOUR.test(part) && part.length < 28
  // `VALVE, BALL;` is a ball valve. Without the `;` a second word may be anything.
  const which = words.includes(';') && noun.length < 30 ? beside.filter(isPlain).slice(0, 2) : []
  const facts = [...beside.filter((part) => !which.includes(part)), ...partsOf(under.join(';'))]
  const all = [...facts, ...partsOf(after)]
  const first = (of: RegExp, among = facts): string | undefined => among.map((fact) => of.exec(fact)?.[1]).find((said) => said !== undefined && said.trim() !== '')
  const isShort = (said: string | undefined): said is string => said !== undefined && said.length < 28
  const has = (said: string): boolean => [noun, ...which].join(' ').toLowerCase().includes(said.toLowerCase())

  const type = first(KIND)
  // A kind nobody put a name to: `FILTER, AIR;FIBER DUST SHEET,…`.
  const kind = isShort(type) ? type : facts.find((fact) => isPlain(fact) && !has(fact))
  const isBySize = BY_SIZE.test(`${noun} ${which.join(' ')}`)
  const material = first(MADE_OF)
  const made = isBySize && !hasPart && isShort(material) && !has(material) ? material : ''
  const isBefore = kind !== undefined && isShort(type)
  const name = [isBefore && !has(kind) ? kind : '', made, ...which, noun].filter((part) => part !== '').map(lower).join(' ')

  const size = first(SIZE)
  const measured = first(MEASURES) ?? facts.find((fact) => /\d\s*[x×*]\s*\d/i.test(fact) || /^\d+(?:[./]\d+)?\s*(?:mm|cm|m|in(?:ch(?:es)?)?|")\b/i.test(fact))
  const volts = all.map((fact) => figure(fact, VOLTS)).find((said) => said !== '') ?? ''
  const power = all.map((fact) => figure(fact, POWER)).find((said) => said !== '') ?? ''
  const amps = all.map((fact) => figure(fact, AMPS)).find((said) => said !== '') ?? ''
  const holds = first(HOLDS)
  const figures: string[] = [isShort(size) ? size : '', volts, power === '' ? amps : power, isShort(holds) && amps + power + volts === '' ? holds : '']
  // With no part number, what it measures is all there is to tell it by.
  const isBare = !figures.some((each) => each !== '')
  if (isBare && !hasPart && measured !== undefined && measured.length < 40) figures.push(measured)
  const head = [calm(name), ...figures.filter((each) => each !== '' && !name.includes(each))].join(' ')

  const model = hasPart ? undefined : first(MODEL, all)
  const purpose = first(FOR)
  const also = [!isBefore && kind !== undefined ? lower(kind) : '', model === undefined ? '' : `model ${model}`].filter((part) => part !== '')
  // "Brake shoe" alone could be for anything.
  const forWhat = isBare && also.length === 0 && isShort(purpose) && name.split(' ').length < 4 && !has(purpose) ? ` for ${lower(purpose)}` : ''
  return [`${head}${forWhat}`, ...also].join(', ')
}
