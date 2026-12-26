/**
 * What a business is about, from what its owner said (§O).
 *
 * "The description is the primary source of meaning; the name supplies brand
 * context and lettering, never an inferred industry that contradicts the
 * description." A generator repairer called Sunrise Bakery is not given bread,
 * so nothing here reads the name for anything but its first letters.
 */
import type { Motif } from './motifs'

/**
 * Words to drawings, a row to a trade: a table anybody can read and add to.
 *
 * A word is matched from its beginning, so `cater` finds "catering"; with `$`
 * it is the whole word. `bus` alone made every "business" a transport company.
 */
const TRADES: readonly { readonly words: readonly string[]; readonly motifs: readonly Motif[] }[] = [
  { words: ['engineer', 'mechanic', 'generator', 'machine', 'weld', 'fabricat', 'repair', 'pump', 'industr', 'maintenance'], motifs: ['settings', 'bolt', 'engine', 'tool', 'gauge', 'propeller'] },
  { words: ['farm', 'agric', 'crop', 'poultry', 'livestock', 'seed', 'harvest', 'fish', 'garden'], motifs: ['plant', 'leaf', 'tractor', 'fish', 'egg', 'sun'] },
  { words: ['shop', 'store', 'retail', 'trading', 'trader', 'supermarket', 'boutique', 'wholesale', 'market$', 'provision'], motifs: ['shopping-bag', 'tag', 'basket', 'building-store', 'package', 'scale'] },
  { words: ['transport', 'logistic', 'haul', 'deliver', 'courier', 'freight', 'truck', 'lorr', 'bus$', 'ship', 'travel'], motifs: ['truck', 'route', 'steering-wheel', 'package', 'world', 'anchor'] },
  { words: ['school', 'tutor', 'teach', 'academ', 'college', 'lesson', 'train', 'educat', 'course'], motifs: ['book', 'pencil', 'school', 'bulb', 'compass', 'abacus'] },
  { words: ['software', 'tech', 'comput', 'data', 'network', 'web', 'digital', 'app$', 'internet', 'cyber'], motifs: ['device-laptop', 'cpu', 'network', 'code', 'topology-star', 'chart-line'] },
  { words: ['cosmetic', 'beaut', 'salon', 'hair', 'skin', 'spa$', 'makeup', 'barber', 'nail', 'perfum'], motifs: ['flower', 'scissors', 'brush', 'sparkles', 'butterfly', 'diamond'] },
  { words: ['food', 'restaurant', 'cater', 'baker', 'bread', 'kitchen', 'chop', 'cook', 'snack', 'grill', 'pastr', 'cake'], motifs: ['chef-hat', 'soup', 'bread', 'cup', 'flame', 'carrot'] },
  { words: ['builder', 'building', 'construct', 'plumb', 'paint', 'tile', 'tiler', 'roof', 'mason', 'cement', 'block', 'carpent', 'contractor'], motifs: ['hammer', 'building', 'ruler', 'ladder', 'wall', 'crane'] },
  { words: ['tailor', 'fashion', 'cloth', 'textile', 'sew', 'fabric', 'wear', 'shoe', 'bag$', 'bags$', 'jewel'], motifs: ['needle-thread', 'shirt', 'hanger', 'scissors', 'diamond', 'crown'] },
  { words: ['pharm', 'clinic', 'hospital', 'medic', 'nurs', 'dent', 'drug', 'health', 'doctor', 'lab$', 'laborator'], motifs: ['pill', 'stethoscope', 'heartbeat', 'first-aid-kit', 'microscope', 'shield-check'] },
  { words: ['car$', 'cars$', 'auto', 'tyre', 'tire', 'vehicle', 'motor', 'spare'], motifs: ['car', 'wheel', 'engine', 'gauge', 'steering-wheel', 'tool'] },
  { words: ['event', 'part$', 'parties', 'wedding', 'decor', 'music', 'dj$', 'entertain', 'rental'], motifs: ['confetti', 'balloon', 'music', 'flower', 'glass', 'microphone'] },
  { words: ['estate', 'propert', 'rent', 'letting', 'hotel', 'lodge', 'apartment', 'house'], motifs: ['home', 'key', 'building-skyscraper', 'door', 'bed', 'map-pin'] },
  { words: ['photo', 'video', 'film', 'studio', 'camera'], motifs: ['camera', 'aperture', 'movie', 'photo', 'sun', 'focus-2'] },
  { words: ['print', 'sign', 'graphic', 'design', 'brand', 'advert', 'market', 'art$', 'artist'], motifs: ['palette', 'printer', 'pencil', 'brush', 'color-swatch', 'bulb'] },
  { words: ['solar', 'electri', 'batter', 'inverter', 'power$', 'energy'], motifs: ['solar-panel', 'plug', 'battery', 'sun', 'bolt', 'bulb'] },
  { words: ['account', 'financ', 'audit', 'consult', 'loan', 'insur', 'law', 'legal', 'invest', 'advis'], motifs: ['chart-line', 'shield-check', 'scale', 'briefcase', 'coins', 'compass'] },
  { words: ['clean', 'laundr', 'wash', 'hygien'], motifs: ['droplet', 'bucket', 'spray', 'wash', 'sparkles', 'wind'] },
  { words: ['furnitur', 'interior', 'wood', 'upholst'], motifs: ['armchair', 'sofa', 'lamp', 'bed', 'trees', 'ruler'] },
  { words: ['vet', 'vets', 'pet$', 'pets$', 'animal'], motifs: ['paw', 'dog', 'fish', 'horse', 'feather', 'heart'] },
  { words: ['gym', 'fitness', 'sport', 'football'], motifs: ['barbell', 'ball-football', 'trophy', 'heartbeat', 'stopwatch', 'run'] },
  { words: ['drink', 'juice', 'beverage', 'bar$', 'wine', 'sachet', 'bottled', 'borehole'], motifs: ['bottle', 'glass', 'droplet', 'lemon', 'milk', 'ripple'] },
  { words: ['fuel', 'petrol', 'gas$', 'oil$', 'filling'], motifs: ['gas-station', 'flame', 'droplet', 'barrel', 'gauge', 'truck'] },
  { words: ['phone', 'electronic', 'gadget', 'access'], motifs: ['device-mobile', 'headphones', 'plug', 'cpu', 'battery', 'device-tv'] },
  { words: ['security', 'guard', 'cctv'], motifs: ['shield-check', 'lock', 'key', 'eye', 'camera', 'bell'] },
]

/** For whatever no row covers, and after the trade's own have been used. */
const FALLBACK: readonly Motif[] = ['hexagons', 'infinity', 'stack-2', 'topology-star', 'asterisk', 'circles']

export interface Meaning {
  /** The trade's own first, one from each in turn where there are several. */
  readonly motifs: readonly Motif[]
  /** Drawings that stand for nothing in particular. */
  readonly plain: readonly Motif[]
  /** How many trades the description named. */
  readonly trades: number
  /** From the NAME: lettering, not industry. */
  readonly initials: string
}

const said = (words: readonly string[], sought: string): boolean =>
  sought.endsWith('$') ? words.includes(sought.slice(0, -1)) : words.some((word) => word.startsWith(sought))

export function meaningOf(description: string, name: string): Meaning {
  const words = description.toLocaleLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word !== '')
  const found = TRADES.filter((trade) => trade.words.some((sought) => said(words, sought)))
  const motifs = new Set<Motif>()
  for (let at = 0; at < 6; at += 1) for (const { motifs: own } of found) own.slice(at, at + 1).forEach((motif) => motifs.add(motif))
  return { motifs: [...motifs], plain: FALLBACK.filter((motif) => !motifs.has(motif)), trades: found.length, initials: initialsOf(name) }
}

/**
 * The first letter of the first two words, as their own script writes it: an
 * Arabic or accented initial is the initial.
 */
export function initialsOf(name: string): string {
  const words = name
    .trim()
    .split(/[\s\-_]+/u)
    .filter((word) => /\p{L}/u.test(word))
  return words.slice(0, 2).map((word) => (/\p{L}\p{M}*/u.exec(word)?.[0] ?? '').toLocaleUpperCase()).join('')
}
