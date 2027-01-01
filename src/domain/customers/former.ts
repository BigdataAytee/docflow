/**
 * A CUSTOMER WHO WAS ARCHIVED (owner, 31 Dec 2026 and 1 Jan 2027). One with
 * nothing to their name can be deleted. One with documents never can: they are
 * archived, which is out of the customers, out of every
 * list to choose from and never matched again, and the papers they are named on
 * go on saying who they were for. Kept as a mark among their labels, so nothing
 * new has to be stored.
 */
export const FORMER = 'docflow:deleted'

interface Labelled {
  readonly labels?: readonly string[]
}
export const isFormer = (customer: Labelled): boolean => customer.labels?.includes(FORMER) === true
/** Whoever is still in the book. */
export const inTheBook = <T extends Labelled>(customers: readonly T[]): readonly T[] => (customers.some(isFormer) ? customers.filter((each) => !isFormer(each)) : customers)
