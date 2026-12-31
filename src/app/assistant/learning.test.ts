import { describe, expect, it } from 'vitest'

import { MAX_LESSON as SERVER_LESSON, MOST_LEARNED as SERVER_MOST } from '../../../worker/rules'
import { MAX_LESSON, MOST_LEARNED, lessonsIn, withLessons } from './learning'

describe('what is a lesson, and what is only about this one', () => {
  it.each([
    'Don’t put the dimensions in the description.',
    "I don't want VAT in the total",
    'No, never add the colour.',
    'I want 7.5% VAT to just be on customer note, not on the sheet for calculation',
    'You should not write the size of the filter',
    'VAT should only be in the note',
    'From now on use the Sikky design',
    'Stop adding VAT to quotations',
  ])('keeps %j', (words) => expect(lessonsIn(words)).toEqual([words]))

  it.each([
    'Quote Okoro 2 pumps at 9,000', 'I want an invoice for Okoro', 'I want oil filter, 5 pieces', 'the pump should be 5', 'don’t add it', 'Don’t change this one', 'don’t worry about that',
    'Take VAT off this quotation', 'Always charge 45,000 for delivery', 'why do you never add VAT?', 'line 2 should not be there', 'Stop', 'I don’t understand', 'don’t do that',
  ])('leaves %j', (words) => expect(lessonsIn(words)).toEqual([]))

  it('takes only the sentence that is one', () =>
    expect(lessonsIn('That is wrong. Don’t put the colour in the description. Make it 5 pumps.')).toEqual(['Don’t put the colour in the description.']))
  it('learns nothing off something pasted', () => expect(lessonsIn(`Never do that again please. ${'x '.repeat(700)}`)).toEqual([]))
  it('is kept once, the newest last, and only so many', () => {
    expect(withLessons(['Never add VAT.', 'Always say so.'], ['never add VAT'])).toEqual(['Always say so.', 'never add VAT'])
    expect(withLessons(Array.from({ length: MOST_LEARNED }, (_, at) => `rule ${at}`), ['new'])).toHaveLength(MOST_LEARNED)
  })
  it('is what the server takes', () => expect([MOST_LEARNED, MAX_LESSON]).toEqual([SERVER_MOST, SERVER_LESSON]))
})
