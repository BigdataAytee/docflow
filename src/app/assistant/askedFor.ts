/**
 * WHICH LINE OF THE ENQUIRY ONE OF THE MODEL'S LINES IS. It is given the whole
 * page and writes a word or two and a number, and the number it picks is as
 * often the buyer's store code. The enquiry's own line says what the thing is
 * and which of its numbers is the part number, so that is what is gone by.
 */
import { together } from '../../domain/requests/order'
import { partNumberOf } from '../../domain/requests/partNumber'
import type { RequestLine } from '../../domain/requests/types'
import { offeredOn } from '../../features/requests/details'
import { fold } from '../../features/requests/match'
import { wantedIn } from './ahead'
import type { Bench } from './bench'

type Asked = Pick<RequestLine, 'description' | 'name' | 'itemNumber'>
const read = new Map<string, readonly Asked[]>()
/** A file is read once, however many lines are made of it. */
function linesIn(text: string): readonly Asked[] {
  let lines = read.get(text)
  if (lines === undefined) {
    lines = wantedIn(text).parts.map(({ part_number, buyers_code, description = '' }) => ({ description, itemNumber: buyers_code ?? part_number ?? '' }))
    if (read.size > 20) read.clear()
    read.set(text, lines)
  }
  return lines
}
const wordsIn = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? []

export function askedFor(bench: Bench, { description, part_number = '' }: { readonly description: string; readonly part_number?: string }): Asked | undefined {
  const files = [...bench.files.values()].flatMap(({ text }) => linesIn(text))
  const kept = together(bench.now()).flatMap((request) => [...request.lineItems, ...(offeredOn(request)?.lineItems ?? [])])
  const number = fold(part_number).tight
  if (number !== '') {
    const isIt = (line: Asked): boolean => [line.itemNumber ?? '', partNumberOf(line)?.number ?? ''].some((each) => fold(each).tight === number)
    return files.find(isIt) ?? kept.find(isIt)
  }
  // By its words, only among what was just given, and only where one line has them all.
  const words = wordsIn(description)
  const near = files.filter((line) => {
    const there = new Set(wordsIn(line.description))
    return words.length > 0 && words.every((word) => there.has(word))
  })
  return near.length === 1 ? near[0] : undefined
}
