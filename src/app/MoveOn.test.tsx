import { afterEach, describe, expect, it } from 'vitest'

import { free } from './MoveOn'
import { talkingIs } from './assistant/talking'
import { unsaved } from './intake/unsaved'

describe('when an open page may move on to a newer version', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    unsaved.clear()
    talkingIs(() => false)
  })

  it('may, on Home or in the chat with nothing going on, and nowhere else', () => {
    expect([free('/'), free('/assistant')]).toEqual([true, true])
    expect(free('/doc/1')).toBe(false)
  })
  it('does not while something is typed or a box is being typed in', () => {
    document.body.innerHTML = '<input value="Oko">'
    expect(free('/')).toBe(false)
    document.body.innerHTML = '<textarea></textarea>'
    expect(free('/')).toBe(true)
    document.querySelector('textarea')?.focus()
    expect(free('/')).toBe(false)
  })
  it('does not over an open sheet, a file still being kept, or a conversation', () => {
    document.body.innerHTML = '<div role="dialog"></div>'
    expect(free('/')).toBe(false)
    document.body.innerHTML = ''
    unsaved.add('p1')
    expect(free('/')).toBe(false)
    unsaved.clear()
    talkingIs(() => true)
    expect(free('/')).toBe(false)
  })
})
