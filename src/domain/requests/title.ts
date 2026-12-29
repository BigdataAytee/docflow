/**
 * WHAT A REQUEST IS CALLED (owner, 29 Dec 2026): the buyer's own number, the
 * RFQ or PR on it, once a person has said that is it. Until then, and where
 * there is none, the app's own `REQ-0001`, which it keeps either way.
 *
 * That it was said is on a page and not in a column: `RequestPage.called`.
 */
import { isOrder, orderTitle } from './order'
import type { RequestPatch, RequestRecord } from './types'

type Titled = Pick<RequestRecord, 'number' | 'pages' | 'buyerReference'>

/** Whether somebody has been asked, and answered. "It has none" is an answer. */
export const isCalled = (request: Pick<RequestRecord, 'pages'>): boolean => request.pages.some((page) => page.called === true)

export const titleOf = (request: Titled): string => (isOrder(request) ? orderTitle(request) : isCalled(request) && request.buyerReference?.trim() ? request.buyerReference.trim() : request.number)

/** What they said it is. Blank is none, and it is not asked about again. */
export const called = (request: RequestRecord, name: string): RequestPatch => ({
  buyerReference: name.trim(),
  pages: request.pages.map((page, index) => (index === 0 ? { ...page, called: true } : page)),
})

/** A number nobody has been shown is nobody's answer. */
export const notCalled = (pages: RequestRecord['pages']): RequestRecord['pages'] =>
  pages.map((page) => {
    if (page.called === undefined) return page
    const { called: _said, ...rest } = page
    return rest
  })
