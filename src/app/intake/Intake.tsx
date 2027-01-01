/**
 * WHERE EVERYTHING DROPPED IN GOES (the owner's prompt of 23 Dec 2026).
 *
 * "The request appears the instant you drop the file, with the picture there,
 * and the reading happens quietly behind it while you carry on."
 *
 * ABOVE THE ROUTES, so walking away from a screen stops nothing: the reading
 * used to belong to the list, and the record waited for it. Now the record is
 * written first and everything else is added to it (`pages.ts`).
 *
 * What it may ask is exactly one thing, and it asks AFTER, on the request
 * itself: a reference another request already has. (Who it is from is asked
 * there too, by the screen, from the record.) An app closed before the answer
 * keeps the two apart, which loses nothing.
 */

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

import { todayIso } from '../../domain/dates/calendar'
import type { LocaleProfile } from '../../domain/locale/profile'
import { format } from '../../domain/locale/data/strings'
import { duplicateVerdict, sameReference } from '../../domain/requests/duplicates'
import { called, isCalled, notCalled, titleOf } from '../../domain/requests/title'
import { isOrder, looksLikeOrder, orderNumberIn, together, turned } from '../../domain/requests/order'
import { fingerprintOf } from '../../domain/requests/fingerprint'
import { type RequestPage, type RequestRecord, reliedOn } from '../../domain/requests/types'
import { capturePorts } from '../../features/capture/ports'
import { kindOf, nameOf } from '../../features/requests/files/land'
import { withPage, withTyped } from '../../features/requests/ingest'
import { heldAlready, likeness, paperIn, paperOf } from '../../features/requests/already'
import { agreed, declined } from '../../features/requests/details'
import { type RfqReading, readRfq, readTyped, referenceFrom } from '../../features/requests/rfq'
import { useCompany } from '../context'
import { useAppData } from '../store'
import { inTime, TookTooLong } from '../../web/inTime'
import { isHeic } from '../../features/photos/heic'
import { photoLost } from '../../features/requests/camera'
import { Arriving } from './Arriving'
import { setArriving, showFile } from './live'
import { pageWork, type PageWork } from './pages'

/** Something to say, and the request it is about, if it is about one. */
export interface Note {
  readonly text: string
  readonly requestId?: string | undefined
}

/** The one that had it first, and the number they share: '' when it is what they ask for that is the same. */
export interface Repeated {
  readonly requestId: string
  readonly reference: string
}

export interface Intake {
  /**
   * Each file a request of its own, or all of them pages of `into`. Answers
   * with the requests made, as soon as they exist and long before they are read.
   */
  take(files: readonly Blob[], into?: string, as?: 'order'): Promise<readonly RequestRecord[]>
  takeText(text: string, into?: string, as?: 'order'): Promise<readonly RequestRecord[]>
  readAgain(requestId: string, page: RequestPage): void
  /** The details of pictures nobody could say, asked for again. */
  askAgain(requestId: string, pages: readonly RequestPage[]): void
  /** What was read off its pictures is right: onto the record with it. */
  agree(requestId: string): Promise<void>
  /** What it is called: the buyer's number, as somebody said it is, or '' for none. */
  call(requestId: string, name: string): Promise<RequestRecord | null>
  /** Which one it is now: it may have been the same as another, and put with it. */
  homeOf(requestId: string): string
  /** What a person says is on a page. Nothing takes it away again. */
  /** Put in the other list. */
  turn(requestId: string, into: 'order' | 'request'): Promise<void>
  typeIn(requestId: string, pageId: string, text: string): Promise<void>
  /** By the request that came second. */
  readonly repeated: ReadonlyMap<string, Repeated>
  answer(requestId: string, answer: 'add' | 'separate'): Promise<void>
  readonly note: Note | null
  clearNote(): void
}

const IntakeContext = createContext<Intake | null>(null)

export function useIntake(): Intake {
  const value = useContext(IntakeContext)
  if (value === null) throw new Error('useIntake must be used inside an IntakeProvider.')
  return value
}

/** What a person typed is on a page, its number being the order's own where it is one. */
function typed(words: string, order: boolean, profile: LocaleProfile): RfqReading {
  const { buyerReference, ...rest } = readTyped(words, profile)
  const number = order ? orderNumberIn(words) : buyerReference
  return number === undefined ? rest : { ...rest, buyerReference: number }
}

/** Somebody has said these are two. On this device: a question asked again on another costs a tap. */
const APART = 'docflow-apart'
const pair = (one: string, other: string): string => [one, other].sort().join('+')
const apartNow = (): readonly string[] => {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(APART) ?? '[]')
    return Array.isArray(kept) ? kept.map(String) : []
  } catch {
    return []
  }
}
const areApart = (one: string, other: string): boolean => apartNow().includes(pair(one, other))
const saidApart = (one: string, other: string): void => {
  try {
    localStorage.setItem(APART, JSON.stringify([...apartNow(), pair(one, other)].slice(-200)))
  } catch {
    // No room, or not allowed: it is asked again the next time.
  }
}

/** Longer than a file takes, even one the phone has to fetch from its own cloud. */
const LAND_MS = 60_000

export function IntakeProvider({ children }: { readonly children: ReactNode }) {
  const { profile, repositories, strings } = useCompany()
  const { actions, loading } = useAppData()
  const [repeated, setRepeated] = useState<ReadonlyMap<string, Repeated>>(new Map())
  const repeatedNow = useRef(repeated)
  repeatedNow.current = repeated
  const [note, setNote] = useState<Note | null>(null)

  // Work goes on across renders, so it reads these as they are and not as
  // they were when it began.
  const here = useRef({ actions, profile, repositories, strings })
  here.current = { actions, profile, repositories, strings }

  /** Made here and never looked at for a repeated reference yet. */
  const fresh = useRef(new Set<string>())
  /** Added to another request, and which. */
  const moved = useRef(new Map<string, string>())
  const line = useRef<Promise<unknown>>(Promise.resolve())

  const [homeOf] = useState(() => (id: string): string => moved.current.get(id) ?? id)
  const [work] = useState<PageWork>(() => {
    return pageWork({
      actions: () => here.current.actions,
      assetOf: (id) => here.current.repositories.assets.get(id),
      discard: (id) =>
        here.current.repositories.assets.discard(id, { idempotencyKey: `asset.discard:${id}` }).catch(() => undefined),
      homeOf,
      details: (stored, words) =>
        withPage(stored, [], reading(words, isOrder(stored)), here.current.actions.now().customers),
      onRead: (request) => void sorted(request),
      onSeen: (request) => void ask(request),
      onProblem: (id, cause) => setNote({ text: failure(cause), requestId: homeOf(id) }),
    })
  })

  /** What some words say. On an order its number is the order's own, and never the enquiry's that it answers. */
  const reading = (words: string, order: boolean): RfqReading => {
    const { buyerReference, ...rest } = readRfq(words, here.current.profile)
    const number = order ? orderNumberIn(words) : buyerReference
    return number === undefined ? rest : { ...rest, buyerReference: number }
  }

  /** Dropped among the requests and headed a purchase order: it goes with those, and says so. */
  const sorted = async (request: RequestRecord): Promise<void> => {
    if (fresh.current.has(request.id) && !isOrder(request) && request.quotationId === undefined && looksLikeOrder(request.pages.map(reliedOn).join('\n'))) {
      const { actions, strings } = here.current
      const order = await actions.updateRequest(request.id, (stored) => turnedInto(stored, 'order'))
      if (order === null) return
      setNote({ text: strings.requests.orderSorted, requestId: request.id })
      return ask(order)
    }
    return ask(request)
  }
  const turnedInto = (stored: RequestRecord, into: 'order' | 'request') => turned(stored, into, (words) => referenceFrom(words, here.current.profile))

  const failure = (cause: unknown): string =>
    format(here.current.strings.requests.fileFailed, {
      reason:
        cause instanceof TookTooLong
          ? here.current.strings.requests.tookTooLong
          : cause instanceof Error
            ? cause.message
            : String(cause),
    })

  /**
   * Whether it is one that is here already (owner, 30 Dec 2026), each time more
   * is known of it. Certain, it is put with that one and nobody is asked. Once
   * somebody has worked on it (`again`), or quoted it, it is only ever asked.
   */
  const ask = async (request: RequestRecord, again = false): Promise<void> => {
    if (!(again || fresh.current.has(request.id))) return
    const { actions, strings } = here.current
    const others = together(actions.now()).filter((held) => held.id !== request.id && isOrder(held) === isOrder(request) && held.pages.length > 0)
    const paper = paperOf(request)
    const found = heldAlready(paper, others)
    if (found === undefined) return
    const isWaiting = request.pages.some((page) => page.reading === 'waiting' || page.details?.state === 'waiting')
    // What is still being read may yet say for certain.
    if (!found.sure && isWaiting && !again) return
    fresh.current.delete(request.id)
    const first = found.request
    // Read at last, after its copy was: the one that was here first is never the one to go.
    const isOlder = !again && request.number.localeCompare(first.number) < 0
    if (!found.sure || again || isOlder || request.quotationId !== undefined) {
      const reference = sameReference(paper.number, paperOf(first).number) ? paper.number : ''
      const [later, earlier] = isOlder ? [first, request] : [request, first]
      return setRepeated((held) => new Map(held).set(later.id, { requestId: earlier.id, reference }))
    }
    const isCopy = paper.words !== '' && paper.words === paperOf(first).words
    if (isCopy) {
      moved.current.set(request.id, first.id)
      await actions.removeRequest(request.id, true)
    } else await join(request.id, first.id, true)
    setNote({ text: format(isCopy ? strings.requests.heldAlready : strings.requests.putTogether, { number: titleOf(first) }), requestId: first.id })
  }

  /** One request out of two, and nothing of either lost. */
  const join = async (requestId: string, into: string, same = false): Promise<void> => {
    const { actions } = here.current
    // The pages are on the other request before they leave this one: an
    // app closed between the two has them twice, never not at all.
    const joined = await actions.updateRequest(into, (stored) => {
      const from = together(actions.now()).find((held) => held.id === requestId)
      if (from === undefined) return null
      moved.current.set(requestId, into)
      // What was agreed to there comes across with its pages.
      const { buyerName, buyerReference, deadlineAt, deliveryLocation, lineItems } = from
      const known = Object.fromEntries(Object.entries({ buyerName, buyerReference, deadlineAt, deliveryLocation }).filter(([, value]) => value !== undefined))
      // It says nothing that one does not: there is nothing more to agree to.
      const pages = same && stored.lineItems.length >= paperOf(from).goods.length ? (declined(from).pages ?? from.pages) : from.pages
      // Its own name stays, and what the other was called says nothing of it.
      return withPage(stored, isCalled(stored) || stored.buyerReference ? notCalled(pages) : pages, { ...known, lineItems, uncertain: [] }, actions.now().customers)
    })
    if (joined === null) return
    await actions.updateRequest(requestId, () => ({ pages: [] }))
    await actions.removeRequest(requestId, true)
  }

  /** Puts one page where it belongs, or says why not. Everything goes through here, in turn. */
  const place = async (page: RequestPage, into: string | undefined, words: string, order: boolean): Promise<RequestRecord | null> => {
    const { actions, strings } = here.current
    const verdict = duplicateVerdict({ fingerprint: page.fingerprint }, together(actions.now()))
    if (verdict.kind === 'same_image') {
      // Refused, and NAMED: "already added" with no number is a dead end for
      // somebody holding forty screenshots.
      setNote({ text: format(strings.requests.sameImage, { number: titleOf(verdict.request) }), requestId: into })
      return null
    }
    if (into === undefined && words !== '') {
      const held = heldAlready(paperIn(words), together(actions.now()))
      if (held?.sure === true) {
        setNote({ text: format(strings.requests.heldAlready, { number: titleOf(held.request) }) })
        return null
      }
    }
    const { customers } = actions.now()
    if (into !== undefined) {
      return actions.updateRequest(into, (stored) => withPage(stored, [page], reading(words, isOrder(stored)), customers))
    }
    const blank = { receivedAt: todayIso(), changedAt: page.addedAt, lineItems: [], pages: [] }
    const { customerId, ...known } = withPage({ ...blank, id: '', companyId: '', number: '' }, [order ? { ...page, order: {} } : page], reading(words, order), customers)
    const created = await actions.addRequest({
      ...blank,
      ...known,
      ...(customerId === undefined ? {} : { customerId }),
    })
    fresh.current.add(created.id)
    if (words !== '') await sorted(created)
    return created
  }

  const inTurn = <T,>(job: () => Promise<T>): Promise<T> => {
    const mine = line.current.then(job, job)
    line.current = mine.catch(() => undefined)
    return mine
  }

  const newPage = async (print: string | Uint8Array<ArrayBuffer>): Promise<RequestPage> => {
    const fingerprint = await fingerprintOf(print)
    return {
      id: `pg_${crypto.randomUUID()}`,
      ...(fingerprint === null ? {} : { fingerprint }),
      text: '',
      addedAt: new Date().toISOString(),
    }
  }

  const takeOne = async (file: Blob, into: string | undefined, order: boolean): Promise<RequestRecord | null> => {
    const bytes = new Uint8Array(await file.arrayBuffer())
    /*
     * OUR OWN COPY from here on. What was picked is only a way to a file that
     * belongs to somebody else, and a phone clears its camera and share folders
     * when it likes: drawn from that, a picture broke once the original went.
     */
    const held = new File([bytes], nameOf(file), { type: file.type })
    const kind = kindOf(bytes, file.type)
    const page: RequestPage = {
      ...(await newPage(bytes)),
      reading: 'waiting',
      ...(kind === 'picture'
        ? { details: { state: 'waiting' as const } }
        : { file: { name: nameOf(file), type: kind === 'pdf' ? 'application/pdf' : file.type } }),
    }
    // Drawn from the file itself until there is a copy of it to draw.
    if (kind === 'picture' && !isHeic(bytes)) showFile(page.id, held)
    const placed = await place(page, into, '', order)
    if (placed !== null) work.keep(placed.id, page.id, held, bytes)
    return placed
  }

  const intake = useMemo<Omit<Intake, 'repeated' | 'note'>>(() => {
    const take: Intake['take'] = (files, into, as) => {
      setNote(null)
      // Said before a byte of it is read: a large photo takes a moment to arrive.
      setArriving(files.length)
      // Wakes while the record is written. Only for a picture: a PDF or a
      // document has its own words, and most of the time needs no reader.
      if (files.some((file) => file.type.startsWith('image/'))) capturePorts().text.warm?.()
      return inTurn(async () => {
        const made: RequestRecord[] = []
        for (const file of files) {
          try {
            const placed = await inTime(takeOne(file, into, as === 'order'), LAND_MS)
            if (placed !== null) made.push(placed)
          } catch (cause) {
            // One that cannot be opened: still in the cloud, or no room for it.
            setNote({ text: failure(cause), requestId: into })
          } finally {
            setArriving(-1)
          }
        }
        return made
      })
    }
    return {
      take,
      takeText(text, into, as) {
        setNote(null)
        return inTurn(async () => {
          const page = { ...(await newPage(encodeURIComponent(text))), text }
          const placed = await place(page, into, text, as === 'order')
          return placed === null ? [] : [placed]
        })
      },
      readAgain(requestId, page) {
        void here.current.actions
          .updateRequest(requestId, (stored) => ({
            pages: stored.pages.map((held) => (held.id === page.id ? { ...held, reading: 'waiting' as const } : held)),
          }))
          .then(() => work.resume(requestId, { ...page, reading: 'waiting' }))
      },
      askAgain(requestId, pages) {
        const ids = new Set(pages.map(({ id }) => id))
        void here.current.actions
          .updateRequest(requestId, (stored) => ({
            pages: stored.pages.map((held) => (ids.has(held.id) ? { ...held, details: { state: 'waiting' as const } } : held)),
          }))
          .then(() => pages.forEach((page) => work.ask(requestId, page)))
      },
      async agree(requestId) {
        const { actions } = here.current
        const updated = await actions.updateRequest(requestId, (stored) => agreed(stored, actions.now().customers))
        if (updated !== null) void ask(updated)
      },
      async call(requestId, name) {
        let before = ''
        const updated = await here.current.actions.updateRequest(requestId, (stored) => {
          before = stored.buyerReference ?? ''
          return { ...called(stored, name), changedAt: new Date().toISOString() }
        })
        // One it did not have until now: another request may be that very one.
        if (updated !== null && !sameReference(before, name)) void ask(updated, true)
        return updated
      },
      async turn(requestId, into) {
        // Somebody has said which it is: it is not moved back by what it looks like.
        fresh.current.delete(requestId)
        setRepeated((held) => new Map([...held].filter(([id]) => id !== requestId)))
        setNote(null)
        await here.current.actions.updateRequest(requestId, (stored) => ({ ...turnedInto(stored, into), changedAt: new Date().toISOString() }))
      },
      async typeIn(requestId, pageId, text) {
        const { actions, profile } = here.current
        const updated = await actions.updateRequest(requestId, (stored) =>
          withTyped(stored, pageId, text.trim(), (words) => typed(words, isOrder(stored), profile), actions.now().customers),
        )
        if (updated !== null) void ask(updated)
      },
      homeOf,
      clearNote: () => setNote(null),
      async answer(requestId, answer) {
        const found = repeatedNow.current.get(requestId)
        setRepeated((held) => new Map([...held].filter(([id]) => id !== requestId)))
        if (found === undefined) return
        if (answer === 'separate') return saidApart(requestId, found.requestId)
        await join(requestId, found.requestId)
      },
    }
    // Everything it uses is read when it is used.
  }, [])

  /*
   * WHAT WAS LEFT HALF DONE when the app was last closed, taken up again. Once:
   * anything waiting later than this was put there by this same visit.
   */
  const resumed = useRef(false)
  useEffect(() => {
    if (loading || resumed.current) return
    resumed.current = true
    // Put in twice before the app looked for it: asked about, since nobody knows what was done with either.
    const twice = new Map<string, Repeated>()
    const { requests, orders } = here.current.actions.now()
    for (const list of [requests, orders]) {
      const inOrder = [...list].filter(({ pages }) => pages.length > 0).sort((a, b) => a.number.localeCompare(b.number))
      inOrder.forEach((request, at) => {
        const paper = paperOf(request)
        const first = inOrder.slice(0, at).find((held) => !twice.has(held.id) && likeness(paper, paperOf(held)) === 'same' && !areApart(request.id, held.id))
        if (first !== undefined) twice.set(request.id, { requestId: first.id, reference: sameReference(paper.number, paperOf(first).number) ? paper.number : '' })
      })
    }
    if (twice.size > 0) setRepeated((held) => new Map([...twice, ...held]))
    for (const request of together(here.current.actions.now())) {
      const files = new Set<string>()
      for (const page of request.pages) {
        const undrawn = page.assetId === undefined && page.file?.type === 'application/pdf' && page.reading === undefined && page.text.trim() !== ''
        if (page.reading !== 'waiting' && page.unsure !== true && page.details?.state !== 'waiting' && !undrawn) continue
        const file = page.assetId === undefined ? page.file?.assetId : undefined
        // One PDF is opened once, however many of its pages are wanted.
        if (file !== undefined && files.has(file)) continue
        if (file !== undefined) files.add(file)
        work.resume(request.id, page)
      }
    }
  }, [loading, work])

  // The camera took the app down with it: said, or it looks like a photo lost for no reason.
  useEffect(() => {
    if (!photoLost()) return
    const [, on] = /^\/requests\/([^/]+)$/.exec(window.location.pathname) ?? []
    setNote({ text: here.current.strings.requests.photoLost, requestId: on })
  }, [])

  const value = useMemo<Intake>(() => ({ ...intake, repeated, note }), [intake, repeated, note])
  return (
    <IntakeContext.Provider value={value}>
      {children}
      <Arriving />
    </IntakeContext.Provider>
  )
}

