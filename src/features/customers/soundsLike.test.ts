import { describe, expect, it } from 'vitest'

import { soundsLike } from './soundsLike'

const book = ['Okoro & Sons', 'Adeyemi Hardware', 'Chukwu Building Supplies', 'Mama Ngozi', 'Ade'].map((name) => ({ name }))
const near = (heard: string) => soundsLike(heard, book).map((row) => row.name)

describe('soundsLike', () => {
  /** Every one of these is what the model really heard. */
  it.each([
    ["O'Koro and Sons", 'Okoro & Sons'],
    ['a Coro and Sons', 'Okoro & Sons'],
    ['a demi hardware', 'Adeyemi Hardware'],
    ['a day me hardware', 'Adeyemi Hardware'],
    ['Chaku Building Supplies', 'Chukwu Building Supplies'],
    ['Mamma and Gozi', 'Mama Ngozi'],
  ])('%s', (heard, saved) => expect(near(heard)).toEqual([saved]))

  it('offers nobody for a name nothing like the book', () => {
    expect(near('Bello Transport')).toEqual([])
    expect(near('')).toEqual([])
  })
})
