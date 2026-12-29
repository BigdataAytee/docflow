/** The one tool that looks outside: what parts sell for on the web. It changes nothing. */
import { todaysRates } from '../../data/rates'
import { type Searched, searchWeb } from '../../data/webSearch'
import { money } from '../../domain/money/money'
import { searchesFor } from '../../domain/requests/prices'
import { type PartPrices, pricesOn } from '../../domain/requests/webPrices'
import type { RequestLine } from '../../domain/requests/types'
import { formatMoney } from '../../features/customers/formatMoney'
import { together } from '../../domain/requests/order'
import { type Bench, type Looking, type Tools, NotLikeThat } from './bench'
import type { Part } from './past'

/** Free searches are few, and so is anybody's patience. */
const MOST_PARTS = 3

export function searchingTools(bench: Bench, { currency }: Looking): Tools {
  /** Whoever asked for it is nobody else's business. */
  const unnamed = (text: string): string => {
    const { customers, company } = bench.now()
    const names = [...customers.map(({ name }) => name), ...together(bench.now()).map(({ buyerName }) => buyerName ?? ''), company?.name ?? '']
    return names.filter((name) => name.trim().length > 3).reduce((left, name) => left.replaceAll(new RegExp(name.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), ' '), text)
  }
  const one = async (part: Part, home: string): Promise<PartPrices> => {
    const line: RequestLine = { description: unnamed(part.description ?? ''), quantityMilli: 0, ...(part.part_number === undefined ? {} : { itemNumber: part.part_number }) }
    const [search = ''] = searchesFor(line)
    const number = part.part_number?.trim() || (searchesFor(line).find((each) => /^\S*\d\S*$/.test(each)) ?? '')
    if (number === '') throw new NotLikeThat('A part number is needed to search for prices: without one the same thing cannot be told from another. Ask the person for it.')
    const rates = await todaysRates()
    const looked = async (query: string): Promise<{ said: Searched; rows: PartPrices['rows'] }> => {
      const said = await searchWeb(query.replace(/\s+/g, ' ').trim())
      return { said, rows: typeof said === 'string' ? [] : pricesOn(said, number, home, (from) => rates?.of(from, home) ?? null) }
    }
    let { said, rows } = await looked(`${search} for sale`)
    // Nobody has it: once more, by its number alone.
    if (typeof said !== 'string' && rows.length === 0) ({ said, rows } = await looked(`${number} price`))
    return { part: number, rows, ...(typeof said === 'string' ? { problem: said } : {}) }
  }

  return {
    search_prices: async ({ parts }: { parts: Part[] }) => {
      if (parts.length === 0) throw new NotLikeThat('Say which parts.')
      const home = currency()
      const found: PartPrices[] = []
      // One after another: together they would use up what is free at once.
      for (const part of parts.slice(0, MOST_PARTS)) {
        const last = found.at(-1)
        if (last?.problem !== undefined) break
        found.push(await one(part, home))
      }
      bench.show({ kind: 'prices', id: bench.nextId(), home, parts: found })
      return JSON.stringify({
        searched: found.map(({ part, rows, problem }) => ({
          part_number: part,
          ...(problem === 'limit' ? { not_searched: 'The free search has given all it will for now. It can be tried again later.' } : {}),
          ...(problem === 'unreachable' ? { not_searched: 'The search did not answer.' } : {}),
          pages: rows.map(({ shop, title, price, homeMinor }) => ({
            shop,
            // Somebody else's words.
            called: title,
            price: price === undefined ? 'not shown on the page' : `${price.from === true ? 'from ' : ''}${formatMoney(money(price.currency, price.minor))}`,
            ...(homeMinor === undefined || price?.currency === home ? {} : { today_that_is: formatMoney(money(home, homeMinor)) }),
          })),
          ...(rows.length === 0 && problem === undefined ? { nothing: 'No page has this number.' } : {}),
        })),
        ...(parts.length > found.length ? { left_out: parts.slice(found.length).map((part) => part.part_number ?? part.description) } : {}),
        status: 'The list, with a link to every page and a button to use each price, is on the person’s screen. Say in one or two lines the lowest and what to be careful of: that a page calls it something else, that no price is shown. Do not list them. Nothing goes on a document until the person says which price.',
      })
    },
  }
}
