/**
 * What a person wrote as who a document is addressed to: any lines they like,
 * with the customer's name on one of them. What is under the name is the
 * address, which is all that a design with no room for a letter's opening prints.
 */
const plain = (line: string): string => line.trim().toLocaleLowerCase().replace(/[.,;:]+$/, '')

export interface Addressed {
  /** Every line, when the customer is named on one of them. */
  readonly to?: string
  readonly address?: string
}

export function addressedTo(text: string | undefined, name: string): Addressed {
  const written = text?.trim() ?? ''
  if (written === '') return {}
  const lines = written.split('\n')
  const at = name.trim() === '' ? -1 : lines.findIndex((line) => plain(line) === plain(name))
  if (at === -1) return { address: written }
  const under = lines.slice(at + 1).join('\n').trim()
  return { to: written, ...(under === '' ? {} : { address: under }) }
}
