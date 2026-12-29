/**
 * Searching the web, for what a part sells for (owner, 29 Dec 2026). It is free,
 * and asks for no key, no account and no card, so there is nothing it can charge.
 * It is asked straight from the browser, with the part's name and number and
 * nothing else. When it has given enough for now it says so, and that is that:
 * nothing that costs money is ever asked instead.
 */
import type { WebPage } from '../domain/requests/webPrices'
import { inTime } from '../web/inTime'

export const SEARCH_WITH = 'https://api.tavily.com/search'

export type Searched = readonly WebPage[] | 'limit' | 'unreachable'

/** What was found today is not looked for twice: a few searches at a time are all that is free. */
const held = new Map<string, readonly WebPage[]>()

export async function searchWeb(query: string): Promise<Searched> {
  const before = held.get(query)
  if (before !== undefined) return before
  try {
    const answer = await inTime(
      fetch(SEARCH_WITH, {
        method: 'POST',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        headers: { 'Content-Type': 'application/json', 'X-Tavily-Access-Mode': 'keyless' },
        body: JSON.stringify({ query, max_results: 10, search_depth: 'advanced', chunks_per_source: 3 }),
      }),
      25_000,
    )
    if ([402, 429, 432, 433].includes(answer.status)) return 'limit'
    if (!answer.ok) return 'unreachable'
    const { results } = (await answer.json()) as { results?: unknown }
    if (!Array.isArray(results)) return 'unreachable'
    const pages = results.flatMap((each: Partial<Record<keyof WebPage, unknown>> | null) =>
      typeof each?.url === 'string' ? [{ url: each.url, title: String(each.title ?? ''), content: String(each.content ?? '') }] : [],
    )
    held.set(query, pages)
    return pages
  } catch {
    return 'unreachable'
  }
}
