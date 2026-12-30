/**
 * WHERE THE CUSTOMER IS, off their own purchase order: where it says the bill
 * goes, else what stands under their name at the head of it, else where the
 * goods go. Copied as it is written, never ours, and undefined where it is not
 * plain.
 */
const BILL = /^(?:bill(?:ed)?\s*to|invoice\s*(?:to|address)|billing\s*address|sold\s*to)\b\s*[:\-–]?\s*/i
const SHIP = /^(?:deliver(?:y)?\s*(?:to|address|location|place)|ship\s*to|shipping\s*address|place\s*of\s*delivery)\b\s*[:\-–]?\s*/i
/** Where an address is over. */
const ENDS = /\b(?:tel|telephone|phone|mobile|fax|e-?mail|website|www|tin|rc|vat|date|attn|attention|contact|currency|payment|terms|delivery|deliver|ship|bill|invoice)\b|@|\b(?:purchase order|p\.?o\.?\s*(?:no|number|#|:)|l\.?p\.?o)\b|^(?:vendor|supplier|to|from|s\/n|item|description|qty|dear|order)\b|\+?\d[\d\s-]{8,}/i
const PLACE = /\b(?:road|rd|street|str|st|avenue|ave|way|close|crescent|drive|lane|estate|layout|plot|km|kilomet(?:re|er)|block|house|floor|suite|building|industrial|expressway|highway|bypass|wharf|quay|junction|p\.?\s?m\.?\s?b|(?:p\.?\s?o\.?\s?)?box)\b/i
/** `NGA` at the foot of an address: a country, to a computer. */
const COUNTRY = /^(?:NGA?|NIG)\.?$/
const plain = (text: string): string => text.toLowerCase().replace(/\b(?:limited|ltd|plc|company|co|nigeria|nig)\b\.?/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

const A_COMPANY = /^[\p{L}\p{N}&'’.,()\- ]{3,70}\b(?:limited|ltd|plc|incorporated|inc|llc|enterprises|ventures)\b\.?$/iu
/** Whose order it is, where nobody was named: the one company at the head of it, before whoever it is to. Never ours. */
export function buyerOn(words: string, ours: string | undefined): string | undefined {
  const us = plain(ours ?? '').split(' ').find((word) => word.length > 3)
  if (us === undefined) return undefined
  const rows = words.split('\n').map((row) => row.trim()).filter((row) => row !== '').slice(0, 40)
  const to = rows.findIndex((row) => /^(?:supplier|vendor|to|seller)\b/i.test(row))
  const found = new Map((to > 0 ? rows.slice(0, to) : rows).filter((row) => A_COMPANY.test(row) && !plain(row).split(' ').includes(us)).map((row) => [plain(row), row]))
  return found.size === 1 ? [...found.values()][0] : undefined
}

export function addressOn(words: string, buyer: string | undefined, ours: string | undefined): string | undefined {
  const rows = words.split('\n').map((row) => row.trim()).filter((row) => row !== '')
  const them = plain(buyer ?? '')
  const us = plain(ours ?? '').split(' ').find((word) => word.length > 3)
  const isThem = (row: string): boolean => them.length > 3 && ` ${plain(row)} `.includes(` ${them} `)

  /** From here down, as long as it goes on being an address. */
  const block = (first: string, from: number): string | undefined => {
    const kept: string[] = []
    for (const row of [first, ...rows.slice(from, from + 5)]) {
      if (row === '' || (kept.length === 0 && isThem(row) && !PLACE.test(row))) continue
      if (ENDS.test(row) || kept.length === 4) break
      if (COUNTRY.test(row)) continue
      const line = row.replace(/[\s,;]+$/, '')
      // CALABAR, and under it Calabar Cross River: said once.
      if (line.toLowerCase().startsWith(`${kept.at(-1)?.toLowerCase() ?? '\n'} `)) kept.pop()
      kept.push(line)
    }
    const all = kept.join(', ')
    if (!PLACE.test(all) || all.length > 200 || (us !== undefined && plain(all).split(' ').includes(us))) return undefined
    return all.replace(/\.$/, '')
  }
  const under = (label: RegExp): string | undefined => {
    for (const [at, row] of rows.entries()) {
      const said = label.exec(row)
      const found = said === null ? undefined : block(row.slice(said[0].length).trim(), at + 1)
      if (found !== undefined) return found
    }
    return undefined
  }
  /** `Kano Feeds Ltd, 4 Mill Road, Kano`, or the name and the address under it. */
  const headed = (): string | undefined => {
    for (const [at, row] of rows.entries()) {
      if (!isThem(row) || BILL.test(row) || SHIP.test(row)) continue
      const comma = row.indexOf(',')
      const found = block(PLACE.test(row) && comma > 0 && isThem(row.slice(0, comma)) ? row.slice(comma + 1).trim() : '', at + 1)
      if (found !== undefined) return found
    }
    return undefined
  }
  return under(BILL) ?? headed() ?? under(SHIP)
}
