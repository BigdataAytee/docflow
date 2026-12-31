/**
 * The lines under a document's figures, one thing to a line. A thing said again
 * takes the place of what was said before, however either was worded: a note
 * that says "Delivery timeline: immediate" and "Delivery time: 2 weeks" says two
 * things, and only one is true.
 */
import { particularsOf } from './particulars'

export const SAYS = {
  time: /^\s*(?:delivery\s+(?:time(?:line)?|period|date)|lead\s*time)\s*:/i,
  availability: /^\s*availability\s*:/i,
  /** Not "Payment terms: 70% plus VAT", which says something else. */
  tax: /^(?!\s*(?!vat|gst|tva|tax|price)[^:]{2,30}:).*\b(?:vat|gst|tva)\b/i,
  validity: /^\s*(?:validity|valid)\b[^:]*:/i,
} as const
export type Says = keyof typeof SAYS

export const linesIn = (text: string | undefined): string[] => (text ?? '').split('\n').filter((line) => line.trim() !== '')
export const saysOf = (line: string): Says | undefined => (Object.keys(SAYS) as Says[]).find((each) => SAYS[each].test(line))
export const mentions = (text: string | undefined, what: Says): boolean => linesIn(text).some((line) => SAYS[what].test(line))

/** The place a line belongs in: where the same thing is said already, or -1. */
export function placeOf(line: string, lines: readonly string[]): number {
  const { order, tin } = particularsOf(line)
  if (order !== undefined) return lines.findIndex((each) => particularsOf(each).order !== undefined)
  if (tin !== undefined) return lines.findIndex((each) => particularsOf(each).tin !== undefined)
  const says = saysOf(line)
  if (says !== undefined) return lines.findIndex((each) => SAYS[says].test(each))
  const name = /^[^:]{2,30}:\s/.exec(line)?.[0].toLowerCase()
  return name === undefined ? -1 : lines.findIndex((each) => each.toLowerCase().startsWith(name))
}
export function withLine(lines: readonly string[], line: string): string[] {
  const at = lines.includes(line) ? lines.indexOf(line) : placeOf(line, lines)
  return at === -1 ? [...lines, line] : lines.map((each, index) => (index === at ? line : each))
}
/** `Delivery timeline: 2 weeks`, by the name the note has for it already. */
export function named(lines: readonly string[], says: Says, name: string, value: string): string {
  const held = lines.find((each) => SAYS[says].test(each))
  const theirs = held === undefined ? undefined : /^([^:]{2,30}):/.exec(held)?.[1]
  return `${theirs ?? name}: ${value}`
}
/** 21 is three weeks, and 10 is ten days. */
export const span = (days: number): string => (days % 7 === 0 ? `${days / 7} week${days === 7 ? '' : 's'}` : `${days} day${days === 1 ? '' : 's'}`)
