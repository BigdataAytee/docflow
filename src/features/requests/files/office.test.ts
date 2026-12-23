// @vitest-environment node
// jsdom has no `Blob.stream`, which every browser and Node have.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import { officeText, wordsIn } from './office'

const file = (name: string) => new Uint8Array(readFileSync(`tools/browser/fixtures/${name}`))

describe('The words in an office file', () => {
  it('joins a word split across two runs, and undoes the escapes', async () => {
    expect(await officeText(file('enquiry.docx'))).toBe('Please quote for\nGearbox 77-A41 & seals')
  })

  it('has a sheet’s words and its numbers, and not the pointers between them', async () => {
    expect(await officeText(file('enquiry.xlsx'))).toBe('Impeller housing\n880215')
  })

  it('is null for a zip that is something else, or cut short', async () => {
    expect(await officeText(file('enquiry.docx').subarray(0, 200))).toBeNull()
    expect(await officeText(new Uint8Array([0x50, 0x4b, 3, 4]))).toBeNull()
  })

  it('reads a page of HTML without its scripts', () => {
    expect(wordsIn('<p>Two&nbsp;pumps</p><script>var secret = 1</script><p>Agbara</p>')).toBe('Two pumps\nAgbara')
  })
})
