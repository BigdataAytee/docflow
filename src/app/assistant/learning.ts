/**
 * WHAT THEY PUT RIGHT, REMEMBERED (owner, 31 Dec 2026: "it's not learning from
 * its mistake when I correct it"). Worked out here from their own words and never
 * from what the model makes of them: a sentence that says how things are to be
 * every time, or never. What is about one document only is not one, and nor is
 * an amount of money. Said on the chat, with a way to take it back, and listed
 * under "My settings".
 */
import { STANDING } from './threads'

/** As many as the Worker keeps, and as long: `MOST_LEARNED`, `MAX_LESSON`. */
export const MOST_LEARNED = 20
export const MAX_LESSON = 200

const RULE = /^(?:(?:please|ok(?:ay)?|no|and|so|but|also|look|see|again|i said|i told you(?: (?:that|to))?|remember(?: that| to)?)[,\s]+)*(?:don['’]?t(?: ever)?|do not|never|stop|make sure|you (?:should(?:n['’]?t| not| never)?|must(?:n['’]?t| not)?|are (?:not )?(?:supposed|meant) to)|i (?:don['’]?t|do not|never) (?:want|like|need)|i (?:always |only |just )?(?:want|like|prefer)|(?:the )?\p{L}+(?: \p{L}+){0,3} (?:should|must|is to|are to)(?:n['’]?t| not| only| just| always| never)?)\b/iu
/** Of one thing, here and now. */
const HERE = /\b(?:this (?:one|time|quotation|quote|invoice|receipt|waybill|document|request|order|po|customer|item|line)|that (?:one|quotation|quote|invoice|receipt|waybill|document|request|order|item|line)|(?:line|item|number|no\.?) \d+|first|second|third|last|today|tomorrow|now|yet|here|there|it|them|him|her)\b|\bthat\W*$/i
/** Nothing to do with how the work is done. */
const IDLE = /\b(?:worry|bother|stress|forget|know|understand|think|mind|mean|care|see|sure (?:that )?(?:you|if|whether))\b/i
/** Wanted made, and not how: "I want an invoice for Okoro" and "the pump should be 5". */
const SAYS_HOW = /\b(?:always|only|just|every|never|not|no)\b|\b(?:do|does|should|must|is|are|wo|ca)n['’]?t\b/i
const ERRAND = /\bi (?:want|need|like|prefer) (?:you to |to )?(?:make|create|send|do|see|quote|add)\b/i
const A_WISH = /\bi (?:always |only |just )?(?:want|like|prefer)\b|\b(?:should|must|is to|are to)\b/i
const A_NO = /\b(?:don['’]?t|do not|never|stop|make sure)\b/i
const MONEY = /[₦$£€]\s?\d|\b\d{1,3}(?:,\d{3})+\b|\b\d{4,}\b|\b\d+\s?(?:k|thousand|million|naira|dollars?)\b/i

export function lessonsIn(said: string): readonly string[] {
  // Something pasted is somebody else's words.
  if (said.length > 1_200) return []
  return said
    .split(/(?<=[.!?])\s+|\n+/)
    .map((each) => each.replace(/\s+/g, ' ').trim())
    .filter((each) => {
      const words = each.split(' ').length
      if (words < 3 || each.length > MAX_LESSON || each.endsWith('?') || MONEY.test(each)) return false
      if (STANDING.test(each)) return !/\b(?:this one|this time)\b/i.test(each)
      if (A_WISH.test(each) && !A_NO.test(each) && !SAYS_HOW.test(each)) return false
      return RULE.test(each) && !HERE.test(each) && !IDLE.test(each) && !ERRAND.test(each)
    })
}

const key = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}%]+/gu, ' ').trim()
/** The newest last, each once, and the oldest let go when there are too many. */
export const withLessons = (kept: readonly string[], fresh: readonly string[]): readonly string[] =>
  [...kept.filter((each) => !fresh.some((one) => key(one) === key(each))), ...fresh].slice(-MOST_LEARNED)
