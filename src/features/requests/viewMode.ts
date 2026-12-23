/**
 * Gallery or tiles, remembered between visits.
 *
 * `localStorage`, like the theme: it is a fact about how this person looks at
 * this phone, not about the business. Guarded, because a private window
 * throws rather than answering, and the worst case is the default.
 */

export type RequestView = 'gallery' | 'tiles'

const KEY = 'docflow.requestsView'

export function readRequestView(): RequestView {
  try {
    return globalThis.localStorage?.getItem(KEY) === 'tiles' ? 'tiles' : 'gallery'
  } catch {
    return 'gallery'
  }
}

export function keepRequestView(view: RequestView): void {
  try {
    globalThis.localStorage?.setItem(KEY, view)
  } catch {
    // It still switches; it just will not be remembered.
  }
}
