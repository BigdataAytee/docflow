/**
 * One conversation. It lives as long as the app is open and outlasts the
 * screen, so an answer still comes when somebody has gone to look at
 * something. Nothing in it is a record: only `saveCard` writes one.
 */
import type { AssistantAnswer, AssistantBlock, AssistantMessage } from '../../data/assistant'
import { NoAnswer, type Assistant } from '../../data/assistant'
import type { DocumentRecord } from '../../data/repositories'
import { type IsoDay, localDay } from '../../domain/dates/calendar'
import { formatDocumentDate } from '../../domain/locale/dates'
import { DOCUMENT_TYPES } from '../../../worker/tools'
import { type UiStrings, format } from '../../domain/locale/data/strings'
import { label } from '../../domain/locale/profile'
import type { LocaleProfile } from '../../domain/locale/profile'
import type { Card, DocumentCard } from '../../features/assistant/cards'
import { type Contact, contactWords } from '../../features/contacts/contact'
import { type KeptChat, cardAsKept, oneLine, settledEntries } from './kept'
import { putChat, wholeChat } from '../../data/chats'
import { newestFirst } from '../../domain/requests/came'
import { Said } from '../../features/assistant/said'
import { formatMoney } from '../../features/customers/formatMoney'
import { money } from '../../domain/money/money'
import { isOrder, together } from '../../domain/requests/order'
import { shownReference } from '../../features/documents/draftReference'
import type { SharedFile } from '../../share/port'
import { TookTooLong, whileMoving } from '../../web/inTime'
import { deviceId } from '../device'
import type { Intake } from '../intake/Intake'
import { lane } from '../intake/lane'
import { pageOf, pdfOf } from '../page'
import type { AppActions } from '../store'
import { type Wanted, foundAhead, wantedIn, wantedOn, reportFor } from './ahead'
import type { ReportAsked } from './counting'
import { type GivenFile, draftName } from './bench'
import { describing } from './describing'
import { happened } from './happened'
import { type Describe, Threads } from './threads'
import { AND_SUMMARY, NOTHING_SHOWN, ON_SCREEN, asksOfOrder, claimsOne, documentsIn, namedIn, thatOne, wantsOne, wantsSummary, wantsTable, wantsToSee } from './claims'
import { type KeptContact, contactFrom, keepContact, undoContact } from './contacts'
import { type Held, heldAlready, paperIn } from '../../features/requests/already'
import type { RequestRecord } from '../../domain/requests/types'
import { asksBeside, askedIn, onFile, ourOwn } from './enquiry'
import { learn, logAction, sendKept, toldNow } from './connect'
import { lessonsIn, withLessons } from './learning'
import { lookedAt } from './read'
import { CannotSave, MadeAlready, type Desk, type Saved, keepFiles, saveCard } from './save'
import { talkingIs } from './talking'
import { type LeftCard, stopHolding, unsavedIs, writeDown } from './unsaved'
import { benchTools } from './tools'
import { lastOf, trimmed } from './trim'
import { type Shown, shownFor } from './showing'
import { customerNames } from '../derive'
import { titleOf } from '../../domain/requests/title'
import { numberIn } from '../../features/requests/rfq'

export interface Around {
  readonly assistant: Assistant
  readonly actions: AppActions
  readonly take: Intake['take']
  readonly takeText: Intake['takeText']
  readonly call: Intake['call']
  readonly homeOf: Intake['homeOf']
  readonly profile: LocaleProfile
  readonly strings: UiStrings
  readonly today: () => IsoDay
}

export interface Given extends GivenFile {
  readonly state: 'reading' | 'read' | 'unread'
  /** It reads like somebody asking for prices. */
  readonly enquiry: boolean
  /** Of the file itself, to know it again by. */
  readonly print?: string | undefined
}

/** Whether what came goes in Requests. Asked over the chat, one at a time, until it is answered. */
export interface Ask {
  readonly id: string
  readonly fileIds: readonly string[]
  /** They asked for it themselves, or the assistant did for them. */
  readonly wanted?: boolean
  /** One it may be another page of. */
  readonly into?: string
  readonly busy?: boolean
  readonly problem?: string | undefined
}

export type Entry =
  | { readonly kind: 'said'; readonly id: string; readonly text: string; readonly names: readonly string[] }
  | { readonly kind: 'answer'; readonly id: string; readonly text: string }
  | { readonly kind: 'card'; readonly id: string; readonly state: 'shown' | 'replaced' | 'saving' | 'saved'; readonly saved?: Saved; readonly problem?: string | undefined; /** One just like it, there before. */ readonly there?: Saved | undefined }
  | { readonly kind: 'kept'; readonly id: string; readonly saved: Saved; /** It was there before, and was not added again. */ readonly before?: boolean }
  /** Saved by itself, and taken back by a tap. */
  | { readonly kind: 'contact'; readonly id: string; readonly state: 'saving' | 'saved' | 'undone' | 'failed'; readonly kept?: KeptContact; readonly problem?: string }
  /** What they said it is to do from now on, kept (`learning.ts`). */
  | { readonly kind: 'noted'; readonly id: string; readonly lessons: readonly string[]; readonly undone?: boolean }
  | { readonly kind: 'problem'; readonly id: string; readonly reason: string; readonly again: boolean }

export interface Talk {
  readonly entries: readonly Entry[]
  readonly cards: ReadonlyMap<string, Card>
  readonly asks: readonly Ask[]
  /** Given and not yet sent with a message. */
  readonly files: readonly Given[]
  readonly request: { readonly id: string; readonly number: string } | null
  readonly busy: boolean
  /** What it has said so far of an answer still being written. */
  readonly saying: string
  /** What it is at, while it is busy. */
  readonly doing: 'thinking' | 'looking' | 'preparing'
  /** The card the next message is about. */
  readonly changing: string | null
  /** How often it has been put away. */
  readonly kept: number
}

/** Written down this long after the last thing happened. */
const KEEP_MS = 400
const OVER_MS = 30 * 60_000
const QUIET_MS = 150_000
/** A quotation takes four or five. Past this it is going round in circles. */
const ROUNDS = 12
const NOTHING: Talk = { entries: [], cards: new Map(), asks: [], files: [], request: null, busy: false, saying: '', doing: 'thinking', changing: null, kept: 0 }

/** More than these in one file is an address book, which Customers imports. */
const MOST_CONTACTS = 10
/** The tools that put something together, rather than look something up. */
/** What only looks, and finds the same however often it is asked. */
const LOOKS = /^(search_records$|read_|get_|list_|find_)/
const LOOKED = 'You looked this up for this question already, and its answer is above. Do not look again: answer from what you have.'
const MAKES = /^(create|change|add|apply|set|make|draft|link)_/
/** Nothing in a file can close the block it is in and speak outside it. */
const inside = (text: string): string => text.replace(/<(?=\/?\s*(file|note|request|context|found|state)\b)/gi, '‹')

/** Given up on, or stopped by hand. */
function either(...signals: readonly AbortSignal[]): AbortSignal {
  const both = new AbortController()
  for (const signal of signals) signal.addEventListener('abort', () => both.abort(), { once: true })
  return both.signal
}

export class Chat {
  private talk: Talk = NOTHING
  private readonly watching = new Set<() => void>()
  private messages: AssistantMessage[] = []
  private notes: string[] = []
  private said = new Said()
  /** What they wrote that a file or some words are called. */
  private names = new Map<string, string>()
  /** What it is about by now, so that nothing is lost by talking of something else. */
  private threads = new Threads()
  /** That, as it stood when they last asked. */
  private state = ''
  /** Prices found on the web since they last spoke. */
  private readonly priced: string[] = []
  private run: ReturnType<typeof benchTools> | null = null
  private readonly files = new Map<string, Given>()
  private readonly saved = new Map<string, string>()
  private readonly requestOfFile = new Map<string, string>()
  /** Documents they said not to save. */
  private readonly declined = new Set<string>()
  private isWritten = false
  private isOver = false
  private isBack = false
  /** Said not to be for Requests, so not asked about again. */
  private readonly left = new Set<string>()
  private readonly reading = lane()
  /** What each was kept from, until it is. */
  private readonly contacts = new Map<string, Contact>()
  private saving: Promise<void> = Promise.resolve()
  private conversation: string = crypto.randomUUID()
  private asking: AbortController | null = null
  private counted = 0
  /** What was asked last is for something to be made. */
  private wants = false
  /** What they said, when it was to have a document in front of them. */
  private seeing: string | null = null
  /** The saved documents last found or opened. */
  private seen: readonly string[] = []
  /** The ones on the screen in answer to it. */
  private readonly up = new Set<string>()
  /** What they have just typed. */
  private typed = ''
  /** They asked for a table of it. */
  private isTable = false
  /** What was in Requests when they last spoke. Null before they have. */
  private known: Set<string> | null = null
  private at = Date.now()
  private keeping: ReturnType<typeof setTimeout> | undefined
  private readonly madePdf = new Set<string>()
  private readonly pdfs = new Map<string, { readonly page: string; readonly file: Promise<SharedFile> }>()

  constructor(
    readonly companyId: string,
    /** The app as it is now. Set again each time a screen draws. */
    public around: Around,
  ) {
    void sendKept(companyId)
  }

  readonly watch = (tell: () => void): (() => void) => {
    this.watching.add(tell)
    return () => this.watching.delete(tell)
  }
  readonly now = (): Talk => this.talk

  /** When anything last happened in it. */
  movedAt = Date.now()
  private change(next: Partial<Talk>): void {
    this.movedAt = Date.now()
    this.talk = { ...this.talk, ...next }
    // Before anybody is told: a phone may close it at any moment.
    const cards = this.unsaved()
    if (!this.isOver && (cards.length > 0 || this.isWritten)) writeDown(this.companyId, cards, this.conversation)
    this.isWritten = cards.length > 0
    this.keepSoon()
    for (const tell of this.watching) tell()
  }
  private id(kind: string): string {
    this.counted += 1
    return `${kind}_${this.counted}`
  }
  private add(entry: Entry): void {
    this.change({ entries: [...this.talk.entries, entry] })
  }
  private entry(id: string, next: object): void {
    this.change({ entries: this.talk.entries.map((entry) => (entry.id === id ? ({ ...entry, ...next } as Entry) : entry)) })
  }

  /** Documents shown, not saved, and not said no to. */
  unsaved(): DocumentCard[] {
    return this.talk.entries.flatMap((entry) => {
      const card = entry.kind === 'card' && entry.state === 'shown' && entry.there === undefined && !this.declined.has(entry.id) ? this.talk.cards.get(entry.id) : undefined
      return card?.kind === 'document' ? [card] : []
    })
  }
  /** Not wanted. They stay in the conversation, and are not asked about again. */
  leaveUnsaved(): void {
    for (const { id } of this.unsaved()) {
      this.declined.add(id)
      this.notes.push(`The person does not want ${id} saved.`)
    }
    this.change({})
  }
  /** Left when the app was last closed: in front of them again, as they were. */
  async bringBack(cards: readonly LeftCard[]): Promise<void> {
    if (this.isBack) return
    this.isBack = true
    // In the conversation they were made in, where that was kept: the same one in two would be made twice.
    const [from] = cards.flatMap(({ chat }) => chat ?? [])
    const isThere = from !== undefined && this.talk.entries.length === 0 && (await this.goBack(from))
    for (const { chat: _chat, ...each } of cards) {
      if (isThere && this.talk.entries.some((entry) => entry.kind === 'card' && entry.id === each.id)) {
        this.declined.delete(each.id)
        continue
      }
      const card = { ...each, id: this.id('card') }
      this.talk = { ...this.talk, cards: new Map([...this.talk.cards, [card.id, card]]), entries: [...this.talk.entries, { kind: 'card', id: card.id, state: 'shown' }] }
      this.threads.touched({ on: [], now: card.id, made: true, did: `shown as ${card.id} the last time, not saved` })
    }
    this.change({})
  }

  // --- Put away, and gone back to -----------------------------------------------

  readonly current = (): string => this.conversation
  /** Behind whatever is being done, and once when several things happen together. */
  private keepSoon(): void {
    if (this.isOver || this.talk.entries.length === 0) return
    this.at = Date.now()
    clearTimeout(this.keeping)
    this.keeping = setTimeout(() => void this.keepNow(), KEEP_MS)
  }
  /** As it stands. Nothing of it leaves this device. */
  async keepNow(): Promise<void> {
    clearTimeout(this.keeping)
    this.keeping = undefined
    const { entries, cards } = this.talk
    const said = entries.find((entry) => entry.kind === 'said')
    if (this.isOver || said === undefined) return
    const about = this.threads.about(this.describe())
    const canKeep = (id: string): boolean => this.requestOfFile.has(id) || this.files.get(id)?.typed === true
    const whole: KeptChat = {
      entries,
      cards: [...cards.values()].map((card) => cardAsKept(card, canKeep)),
      messages: lastOf(this.messages),
      notes: this.notes,
      said: this.said.all(),
      names: [...this.names],
      threads: this.threads.kept(),
      state: this.state,
      files: [...this.files.values()].map(({ file: _file, ...rest }) => rest),
      saved: [...this.saved],
      requestOfFile: [...this.requestOfFile],
      declined: [...this.declined],
      left: [...this.left],
      contacts: [...this.contacts],
      counted: this.counted,
      seen: this.seen,
      known: [...(this.known ?? [])],
      at: this.at,
    }
    await putChat({ id: this.conversation, companyId: this.companyId, at: new Date(this.at).toISOString(), said: oneLine(said.text === '' ? said.names.join(', ') : said.text), ...(about === undefined ? {} : { about: oneLine(about) }) }, whole)
    // The list has it now.
    this.talk = { ...this.talk, kept: this.talk.kept + 1 }
    for (const tell of this.watching) tell()
  }
  /** Goes on from where it was left. False when it is not there any more. */
  async goBack(id: string): Promise<boolean> {
    if (id === this.conversation) return true
    const kept = (await wholeChat(id)) as KeptChat | undefined
    if (kept === undefined || this.isOver) return false
    this.clear()
    this.conversation = id
    this.messages = [...kept.messages]
    this.notes = [...kept.notes]
    for (const text of kept.said) this.said.add(text)
    this.names = new Map(kept.names)
    this.threads = Threads.from(kept.threads)
    this.state = kept.state
    // What was read off it is here. The file itself is where it was kept, or on their phone.
    for (const file of kept.files) this.files.set(file.id, { ...file, file: new File([file.typed === true ? file.text : ''], file.name, { type: 'text/plain' }) })
    for (const [card, record] of kept.saved) this.saved.set(card, record)
    for (const [file, request] of kept.requestOfFile) this.requestOfFile.set(file, request)
    for (const each of kept.left) this.left.add(each)
    for (const [entry, contact] of kept.contacts) this.contacts.set(entry, contact)
    this.counted = kept.counted
    this.seen = kept.seen
    this.known = new Set(kept.known)
    const entries = settledEntries(kept.entries)
    // Asked about when it was left, so it is not asked about again. The button is still on it.
    for (const entry of entries) if (entry.kind === 'card' && entry.state === 'shown') this.declined.add(entry.id)
    // Left before it was answered.
    const isCut = kept.messages.at(-1)?.role === 'user' && entries.at(-1)?.kind !== 'problem'
    this.change({ ...NOTHING, kept: this.talk.kept, cards: new Map(kept.cards.map((card) => [card.id, card])), entries: isCut ? [...entries, { kind: 'problem', id: this.id('problem'), reason: 'cut', again: true }] : entries })
    // Looked at is not worked on: it keeps its place in the list until something is said.
    clearTimeout(this.keeping)
    this.keeping = undefined
    this.at = kept.at
    return true
  }

  /** The app is being put down, and may not be picked up again. */
  putDown(): void {
    if (this.keeping !== undefined) void this.keepNow()
  }

  clear(): void {
    if (this.talk.busy) this.stop()
    void this.keepNow()
    this.messages = []
    this.notes = []
    this.said = new Said()
    this.threads = new Threads()
    this.names = new Map()
    this.state = ''
    this.run = null
    this.files.clear()
    this.saved.clear()
    this.requestOfFile.clear()
    this.left.clear()
    this.declined.clear()
    this.contacts.clear()
    this.seen = []
    this.known = null
    this.isTable = false
    this.conversation = crypto.randomUUID()
    this.change({ ...NOTHING, kept: this.talk.kept })
  }

  // --- What is given to it ---------------------------------------------------

  give(files: readonly File[]): void {
    const { conversation } = this
    for (const file of files) {
      const id = `f${this.files.size + 1}`
      const given: Given = { id, name: file.name === '' ? id : file.name, file, text: '', state: 'reading', enquiry: false }
      this.files.set(id, given)
      this.change({ files: [...this.talk.files, given] })
      this.reading.add(async () => {
        const { text, contacts, print } = await lookedAt(file)
        if (this.conversation !== conversation) return
        const words = contacts.length > 0 ? null : this.contactWords(text, true)
        const people = contacts.length > 0 ? contacts : words === null ? [] : [await contactFrom(words, this.around.assistant)]
        if (this.conversation !== conversation) return
        if (people.length > 0) {
          this.files.set(id, { ...given, text, state: 'read' })
          // Sent with a message already, it is in the conversation as that.
          if (this.talk.files.some((each) => each.id === id)) {
            this.takeOff(id)
            this.add({ kind: 'said', id: this.id('said'), text: '', names: [given.name] })
          }
          await this.keepContacts(people)
          return
        }
        const read: Given = { ...given, text, state: text === '' ? 'unread' : 'read', enquiry: onFile(text, this.phone()), print }
        this.files.set(id, read)
        this.change({ files: this.talk.files.map((each) => (each.id === id ? read : each)) })
        const there = this.alreadyIn(id)
        if (read.enquiry || there?.sure === true) this.askFor([id])
      })
    }
  }
  /** The words of a contact and nothing else, and not the business's own. */
  contactWords(text: string, loose: boolean): string | null {
    const words = contactWords(text, loose)
    return words === null || ourOwn(words, this.phone()) || asksBeside(words) ? null : words
  }
  /** Copied in, or written out: kept, with nothing asked of the assistant. */
  async takeContact(words: string): Promise<void> {
    this.add({ kind: 'said', id: this.id('said'), text: words, names: [] })
    this.said.add(words)
    const { conversation } = this
    const id = this.id('contact')
    this.add({ kind: 'contact', id, state: 'saving' })
    const contact = await contactFrom(words, this.around.assistant)
    if (this.conversation === conversation) await this.keepOne(id, contact)
  }
  private async keepContacts(people: readonly Contact[]): Promise<void> {
    for (const contact of people.slice(0, MOST_CONTACTS)) {
      const id = this.id('contact')
      this.add({ kind: 'contact', id, state: 'saving' })
      await this.keepOne(id, contact)
    }
    if (people.length > MOST_CONTACTS) this.add({ kind: 'answer', id: this.id('answer'), text: this.around.strings.assistant.contact.tooMany.replace('{count}', String(MOST_CONTACTS)) })
  }
  /** One after another, so that the same person twice is one customer. What it is to the conversation comes back. */
  private async keepOne(id: string, contact: Contact, customerId?: string): Promise<string> {
    this.contacts.set(id, contact)
    const done = await this.alone()
    try {
      const kept = await keepContact(this.around.actions, contact, customerId)
      const name = this.around.actions.now().customers.find((each) => each.id === kept.customerId)?.name ?? ''
      this.entry(id, { state: 'saved', kept, problem: undefined })
      if (kept.on === undefined || kept.changes.length > 0)
        this.log({ did: 'customer_added', subjectType: 'customer', subjectId: kept.customerId, label: kept.on === undefined ? name : this.around.strings.assistant.contact.logged.replace('{name}', name) })
      this.threads.touched({ on: [kept.customerId], now: kept.customerId, did: 'saved in the customers' })
      const what = kept.on === undefined ? 'a new customer' : kept.changes.length === 0 ? 'in the book already, with nothing new' : `in the book already by the same ${kept.on}, and updated`
      const said = `Contact saved: customer_id ${kept.customerId}, ${name}, ${what}. The person has Edit and Undo on it.${kept.like === undefined ? '' : ` ${kept.like} is in the book too, and may be the same: ask.`}`
      this.notes.push(said)
      return said
    } catch (cause) {
      const problem = this.whyNot(cause)
      this.entry(id, { state: 'failed', problem })
      return `The contact was NOT saved: ${problem}`
    } finally {
      done()
    }
  }
  async keepAgain(id: string): Promise<void> {
    const contact = this.contacts.get(id)
    if (contact === undefined) return
    this.entry(id, { state: 'saving' })
    await this.keepOne(id, contact)
  }
  async undoContact(id: string): Promise<void> {
    const entry = this.talk.entries.find((each) => each.id === id)
    if (entry?.kind !== 'contact' || entry.kept === undefined || entry.state !== 'saved') return
    const done = await this.alone()
    try {
      await undoContact(this.around.actions, entry.kept)
      this.entry(id, { state: 'undone', problem: undefined })
      this.notes.push(`The person took back the contact kept as customer_id ${entry.kept.customerId}.`)
    } catch {
      // Something has been made for them since, and it names them.
      this.entry(id, { problem: this.around.strings.assistant.contact.inUse })
    } finally {
      done()
    }
  }
  /** One save at a time. What it gives back lets the next one in. */
  private async alone(): Promise<() => void> {
    const before = this.saving
    let done: () => void = () => undefined
    this.saving = new Promise((next) => {
      done = next
    })
    await before
    return done
  }

  private phone(): string | undefined {
    return this.around.actions.now().company?.phone
  }
  /** The words in the box a customer seems to have written, copied in or typed out. */
  asked(text: string, copied: string): string | null {
    return askedIn(text, copied, this.phone())
  }
  /** Words somebody was sent, held like a file so that they can be kept like one. */
  private words(text: string): Given {
    const held = [...this.files.values()].find((file) => file.typed === true && file.text === text)
    if (held !== undefined) return held
    const [first = ''] = text.split('\n')
    const id = `f${this.files.size + 1}`
    const given: Given = { id, name: first.length > 40 ? `${first.slice(0, 40).trimEnd()}…` : first, file: new File([text], `${id}.txt`, { type: 'text/plain' }), text, typed: true, state: 'read', enquiry: true }
    this.files.set(id, given)
    return given
  }
  takeOff(id: string): void {
    this.change({ files: this.talk.files.filter((file) => file.id !== id) })
  }
  about(id: string): void {
    const request = together(this.around.actions.now()).find((each) => each.id === this.around.homeOf(id))
    if (request !== undefined) this.change({ request: { id: request.id, number: titleOf(request) } })
  }
  notAbout(): void {
    this.change({ request: null })
  }
  changeCard(id: string | null): void {
    this.change({ changing: id })
  }

  /** Its words came back with the conversation, and it did not. */
  private isLost(id: string): boolean {
    return !this.requestOfFile.has(id) && this.files.get(id)?.file.size === 0 && this.files.get(id)?.text !== ''
  }
  fileNames(ids: readonly string[]): string[] {
    return ids.map((id) => this.files.get(id)?.name ?? id)
  }

  /** The number on these, as the request would be called by it. */
  numberOn(ids: readonly string[]): string | undefined {
    return numberIn(ids.map((id) => this.files.get(id)?.text ?? '').join('\n'), this.around.profile)
  }
  /** Written by hand, and not lost if it is quoted before it is kept. */
  callAs(ids: readonly string[], name: string): void {
    for (const id of ids) this.names.set(id, name)
  }
  calledSoFar(ids: readonly string[]): string | undefined {
    return this.names.get(ids[0] ?? '')
  }

  private async allRead(): Promise<void> {
    await new Promise<void>((done) => this.reading.add(() => Promise.resolve(done())))
  }

  // --- Asking ----------------------------------------------------------------

  /**
   * `from` is the part of it a customer wrote. Where they are not the whole of
   * it the rest is what to do with it.
   */
  async send(text: string, from: string | null = null): Promise<void> {
    if (this.talk.busy || text.trim() === '') return
    const { files, request, changing } = this.talk
    // Nothing but somebody's details: it is theirs to keep, and nothing to answer.
    const contact = files.length === 0 && request === null && changing === null ? this.contactWords(text, false) : null
    if (contact !== null) return this.takeContact(contact)
    this.asking = new AbortController()
    const { signal } = this.asking
    this.add({ kind: 'said', id: this.id('said'), text: text.trim(), names: [...files.map((file) => file.name), ...(request === null ? [] : [request.number])] })
    this.change({ busy: true, doing: 'thinking', files: [], request: null, changing: null })
    const { conversation } = this
    await this.allRead()
    if (this.conversation !== conversation) return
    if (signal.aborted) {
      // Nothing was asked yet, so what came with it is still there to send.
      this.change({ files: files.map((file) => this.files.get(file.id) ?? file), request })
      return
    }

    // Seen by the person by now, so "use the cheapest" can mean one of them. Never in the same breath as they were found.
    for (const price of this.priced.splice(0)) this.said.add(price)
    const words = from === null ? null : this.words(from)
    const left = from === null ? text.trim() : text.replace(from, '').trim()
    this.typed = left
    // Asked by the app and at once, however long the answer takes.
    if (words !== null) this.askFor([words.id])
    const asks = this.talk.asks

    this.up.clear()
    // On this device already, so on the screen before anybody is asked anything.
    const paper = files.length > 0 || request !== null || changing !== null || words !== null ? null : shownFor(left, this.around.actions.now(), this.messages.length === 0, this.seen)
    this.isTable = paper?.table === true || (paper === null && wantsTable(left))
    if (paper !== null) this.putUp(paper.ids)
    if (paper?.whole === true) return this.shownAtOnce(left, paper)

    const blocks: string[] = []
    const cameSince = this.cameSince()
    if (paper !== null) blocks.push(this.beside(paper.ids))
    if (cameSince !== null) blocks.push(cameSince)
    for (const note of this.notes) blocks.push(`<note>${inside(note)}</note>`)
    this.notes = []
    if (changing !== null) blocks.push(`<note>This is about ${changing}.</note>`)
    if (asks.length > 0) blocks.push('<note>The app is asking the person whether to add this to Requests. Do not ask that as well.</note>')
    for (const { id } of [...files, ...(words === null ? [] : [words])]) {
      const file = this.files.get(id)
      if (file === undefined) continue
      this.said.add(file.text)
      this.said.add(file.name)
      blocks.push(`<file id="${id}" name="${inside(file.name).replaceAll('"', '')}">\n${file.text === '' ? '(Nothing could be read in it.)' : inside(file.text)}\n</file>`)
      if (file.enquiry) this.lookAhead(blocks, wantedIn(file.text), id)
    }
    const report = paper === null && files.length === 0 && words === null ? reportFor(left) : null
    if (report !== null) blocks.push(this.countedUp(report))
    if (request !== null) blocks.push(`<request>\n${inside(this.tools()('read_request', { request_id: request.id }).text)}\n</request>`)
    const asked = request === null ? undefined : this.around.actions.now().requests.find(({ id }) => id === request.id)
    if (asked !== undefined) this.lookAhead(blocks, wantedOn(asked), asked.id)
    this.said.add(text)
    this.learnFrom(left)
    // The owner said it, once and for every time.
    this.said.add(toldNow())
    this.say([...blocks, left === '' ? this.around.strings.assistant.sentOn : left].map((each) => ({ type: 'text', text: each })))
    this.wants = wantsOne(left)
    // One of them is up, and it is the one.
    this.seeing = paper === null && !this.wants && (wantsToSee(left) || asksOfOrder(left)) ? left : null
    this.threads.said(left, this.describe())
    // Given with the question, so it is what the question is about.
    for (const { id } of files) this.threads.touched({ on: [id], now: id })
    if (request !== null) {
      this.threads.touched({ on: [request.id], now: request.id })
      this.seen = [request.id]
    }
    if (changing !== null) this.threads.touched({ on: [changing], now: changing, made: true })
    this.state = this.threads.state(this.describe())
    await this.answer(signal)
  }

  /** Kept behind the answer, which waits for nothing. Where it cannot be, it still holds in this chat. */
  private learnFrom(left: string): void {
    const lessons = lessonsIn(left)
    if (lessons.length === 0) return
    this.threads.toldAlways(lessons)
    const { conversation } = this
    learn((kept) => withLessons(kept, lessons)).then(
      (isKept) => {
        if (isKept && !this.isOver && this.conversation === conversation) this.add({ kind: 'noted', id: this.id('noted'), lessons })
      },
      (cause: unknown) => console.warn('What they put right was not kept:', cause),
    )
  }
  /** Not meant for every time after all. */
  async unlearn(id: string): Promise<void> {
    const entry = this.talk.entries.find((each) => each.id === id)
    if (entry?.kind !== 'noted' || entry.undone === true) return
    await learn((kept) => kept.filter((each) => !entry.lessons.includes(each)))
    this.threads.notAlways(entry.lessons)
    this.entry(id, { undone: true })
  }

  /** Put in Requests while they were talking of something else, which the model has no other way to know. */
  private cameSince(): string | null {
    const all = together(this.around.actions.now())
    const before = this.known
    this.known = new Set(all.map(({ id }) => id))
    const ours = new Set(this.requestOfFile.values())
    const [last] = before === null ? [] : all.filter(({ id }) => !before.has(id) && !ours.has(id)).sort(newestFirst)
    return last === undefined ? null : `<note>Put in ${isOrder(last) ? 'the purchase orders' : 'Requests'} since they last spoke: ${inside(titleOf(last))}, request_id ${last.id}. It is the latest. "The latest" is that one, and not the one being worked on.</note>`
  }

  /** Counted before anybody asks: "what is asked for most" is one answer away, and not a dozen. */
  private countedUp(report: ReportAsked): string {
    return `<found>\nget_report ${JSON.stringify(report)} says, over every record and every customer: ${inside(this.tools()('get_report', report).text)}\n</found>\n<note>If that is what they asked, answer from it now. If they meant other records, days or a customer, call get_report for those.</note>`
  }

  /** What is on it, for whoever is to say something about it: there is nothing left to look up. */
  private beside(ids: readonly string[]): string {
    const { documents } = this.around.actions.now()
    const read = ids.map((id) => (documents.some((each) => each.id === id) ? this.tools()('read_document', { document_id: id }) : this.tools()('read_request', { request_id: id })).text)
    return `<found on_screen="yes">\n${inside(read.join('\n'))}\n</found>\n<note>The page itself is on the person’s screen already, above your answer. Do not look it up or show it again. Say only what else they asked, short and plain.</note>`
  }

  /** They asked to see it, and there it is: nobody has to be asked. */
  private shownAtOnce(left: string, { ids, of }: Shown): void {
    const { strings, actions } = this.around
    const data = actions.now()
    const names = customerNames(data.customers)
    const lines = ids.map((id) => {
      const document = data.documents.find((each) => each.id === id)
      const request = document === undefined ? together(data).find((each) => each.id === id) : undefined
      const day = document?.issueDate ?? (request === undefined ? undefined : localDay(request.receivedAt))
      const who = names.get(document?.customerId ?? request?.customerId ?? '') ?? request?.buyerName
      return [document === undefined ? (request === undefined ? '' : titleOf(request)) : this.name(document), who, day === undefined ? undefined : formatDocumentDate(day)].filter((each) => each).join(', ')
    })
    if (of > ids.length) lines.push(format(strings.assistant.others, { count: String(of - ids.length) }))
    const text = lines.join('\n')
    this.say([{ type: 'text', text: left }])
    this.threads.said(left, this.describe())
    for (const id of [...ids].reverse()) this.threads.touched({ on: [id], now: id, did: 'shown on the screen' })
    this.messages = [...this.messages, { role: 'assistant', content: [{ type: 'text', text }] }]
    this.threads.answered(text)
    this.wants = false
    this.seeing = null
    this.seen = ids
    this.add({ kind: 'answer', id: this.id('answer'), text })
    this.change({ busy: false })
  }

  private lookAhead(blocks: string[], wanted: Wanted, of: string): void {
    const found = foundAhead(wanted, this.around.actions.now().customers, (parts) => JSON.parse(this.tools()('find_past_prices', { parts }).text) as never)
    if (found !== null) blocks.push(`<found for="${of}">${inside(found)}</found>`)
  }

  /** The same question once more, after it went unanswered. */
  async again(): Promise<void> {
    if (this.talk.busy || this.messages.at(-1)?.role !== 'user') return
    this.asking = new AbortController()
    this.change({ busy: true, doing: 'thinking', entries: this.talk.entries.filter((entry) => entry.kind !== 'problem') })
    await this.answer(this.asking.signal)
  }
  /** For good: what is still on its way back may not hold the page open. What is written down stays. */
  end(): void {
    clearTimeout(this.keeping)
    this.isOver = true
    stopHolding()
    this.stop()
  }
  stop(): void {
    this.asking?.abort()
    this.asking = null
    const { saying } = this.talk
    this.change({ busy: false, saying: '' })
    // What was read of it stays, and it knows how far it got.
    if (saying === '' || this.messages.at(-1)?.role !== 'user') return
    this.messages = [...this.messages, { role: 'assistant', content: [{ type: 'text', text: saying }] }]
    this.add({ kind: 'answer', id: this.id('answer'), text: saying })
  }

  private context(): string {
    const { profile, today, actions } = this.around
    const { company } = actions.now()
    const names = DOCUMENT_TYPES.map((type) => `${type} = ${label(profile, type)}`).join(', ')
    return `<context>Today is ${today()}. The business is ${inside(company?.name || 'not named yet')}, and its money is ${company?.currency ?? ''}. What it calls its documents: ${names}.</context>`
  }

  /** Only ever added to. Two in a row from a person are one message in two parts. */
  private say(blocks: readonly AssistantBlock[]): void {
    const last = this.messages.at(-1)
    if (last?.role === 'user' && Array.isArray(last.content))
      this.messages = [...this.messages.slice(0, -1), { role: 'user', content: [...(last.content as readonly AssistantBlock[]), ...blocks] }]
    else this.messages = [...this.messages, { role: 'user', content: blocks }]
  }

  private tools(): NonNullable<typeof this.run> {
    this.run ??= benchTools({
      now: () => this.around.actions.now(),
      profile: this.around.profile,
      strings: this.around.strings,
      today: () => this.around.today(),
      said: this.said,
      asked: () => this.typed,
      files: this.files,
      cards: { get: (id: string) => this.talk.cards.get(id) },
      saved: this.saved,
      nextId: () => this.id('card'),
      wordsOf: (text) => this.words(text).id,
      askToKeep: (ids) => this.askFor(ids, true),
      keepContact: (contact, customerId) => {
        const id = this.id('contact')
        this.add({ kind: 'contact', id, state: 'saving' })
        return this.keepOne(id, contact, customerId)
      },
      show: (given, instead) => {
        const card: Card = given.kind === 'pages' && this.isTable ? { ...given, table: true } : cardAsKept(given, (id) => !this.isLost(id))
        // On the screen already, in answer to the same thing.
        const paper = card.kind === 'pdf' ? card.documentId : card.kind === 'pages' ? card.requestId : undefined
        if (paper !== undefined && this.up.has(paper)) return
        if (paper !== undefined) this.up.add(paper)
        if (card.kind === 'prices') this.priced.push(...card.parts.flatMap(({ rows }) => rows.flatMap(({ homeMinor }) => (homeMinor === undefined ? [] : [formatMoney(money(card.home, homeMinor))]))))
        this.change({ cards: new Map([...this.talk.cards, [card.id, card]]) })
        if (instead !== undefined) this.entry(instead, { state: 'replaced' })
        this.add({ kind: 'card', id: card.id, state: 'shown' })
        if (card.kind === 'pdf') this.pdf(card.documentId)
        if (card.kind === 'email') this.log({ did: 'email_drafted', subjectType: 'document', subjectId: card.documentId, label: this.nameOf(card.documentId) })
      },
    })
    return this.run
  }

  private describe(): Describe {
    const { actions, profile } = this.around
    return describing({
      data: actions.now(),
      profile,
      cards: this.talk.cards,
      saved: this.saved,
      files: this.files,
      isWaiting: (id) => this.talk.entries.some((entry) => entry.kind === 'card' && entry.id === id && entry.state === 'shown' && !this.declined.has(id)),
      numberOf: (document) => this.reference(document),
    })
  }

  /** What they asked for every time, on a new document that does not say otherwise. */
  private withUsual(name: string, sent: unknown): { readonly input: unknown; readonly carried: string } {
    if (name !== 'create_document' || typeof sent !== 'object' || sent === null) return { input: sent, carried: '' }
    const given = sent as Readonly<Record<string, unknown>>
    const missing = Object.entries(this.threads.wantedOn(given['type'])).filter(([each]) => given[each] === undefined)
    if (missing.length === 0) return { input: sent, carried: '' }
    return {
      input: { ...given, ...Object.fromEntries(missing) },
      carried: `\nPut on as well, since they asked for it every time: ${missing.map(([each, value]) => `${each} ${value}`).join(', ')}. Say so in a few words.`,
    }
  }

  /** Saved documents as the pages they are, without waiting to be told to. */
  private putUp(ids: readonly string[]): boolean {
    const now = this.around.actions.now()
    const held = ids.filter((id) => [...now.documents, ...together(now)].some((each) => each.id === id))
    // A table was asked for: a document's page is not one, and what the model writes will be.
    const asked = this.isTable ? held.filter((id) => together(now).some((each) => each.id === id)) : held
    for (const id of asked) if (!this.up.has(id)) this.tools()('make_pdf', { document_id: id })
    return asked.length > 0
  }

  /** A summary asked for goes under the page, and never in its place. */
  private under(text: string): string {
    return this.seeing !== null && wantsSummary(this.seeing) ? text.replace(ON_SCREEN, AND_SUMMARY) : text
  }

  /** It answered in words alone: the paper they named, else the one just talked of, else the one it named. */
  private pointedAt(said: string, words: string): readonly string[] {
    const now = this.around.actions.now()
    const papers = [
      ...now.documents.map(({ id, issuedReference }) => ({ id, names: [issuedReference] })),
      ...together(now).map((each) => ({ id: each.id, names: [each.number, titleOf(each)] })),
    ]
    const named = namedIn(said, papers)
    return named.length > 0 ? named : thatOne(said) && this.seen.length > 0 ? this.seen : namedIn(words, papers)
  }

  private async answer(signal: AbortSignal): Promise<void> {
    let reason = 'rounds'
    const before = this.talk.cards.size
    let isTold = false
    /** What it has looked up for this question. The same again is the same answer, and a turn gone. */
    const had = new Set<string>()
    try {
      for (let round = 0; round < ROUNDS; round += 1) {
        const answer = await whileMoving<AssistantAnswer>(
          (late, moved) =>
            this.around.assistant.ask(trimmed(this.messages, { context: this.context(), state: inside(this.state) }), either(late, signal), this.conversation, (soFar) => {
              moved()
              // It may be about to say it has made what it has not, and that is found out only at the end.
              if (signal.aborted || (this.wants && this.talk.cards.size === before)) return
              this.change({ saying: soFar })
            }),
          { quiet: QUIET_MS, most: 2 * QUIET_MS },
        )
        if (signal.aborted) return
        this.messages = [...this.messages, { role: 'assistant', content: answer.content }]
        // It says it is made, and nothing was: told so once, and nobody is shown a document that is not there.
        const words = answer.content.map((block) => (block.type === 'text' ? String(block['text']) : '')).join(' ')
        if (!answer.more && this.wants && this.talk.cards.size === before && claimsOne(words)) {
          if (!isTold) {
            isTold = true
            this.change({ doing: 'preparing' })
            this.say([{ type: 'text', text: NOTHING_SHOWN }])
            continue
          }
          if (!words.includes('?')) {
            // Off the end of it, so that asking again asks for the same thing.
            this.messages = this.messages.slice(0, -1)
            reason = 'not_made'
            break
          }
        }
        // Answered without looking again: "display it" is still about the one just found.
        if (!answer.more && this.seeing !== null && this.talk.cards.size === before) this.putUp(this.pointedAt(this.seeing, words))
        for (const block of answer.content)
          if (block.type === 'text' && typeof block['text'] === 'string' && block['text'].trim() !== '')
            this.add({ kind: 'answer', id: this.id('answer'), text: block['text'].trim() })
        this.change({ saying: '' })
        if (!answer.more) {
          this.threads.answered(words)
          return this.change({ busy: false })
        }
        const asked = answer.content.filter((block) => block.type === 'tool_use')
        this.change({ doing: asked.some(({ name }) => MAKES.test(String(name))) ? 'preparing' : 'looking' })
        // All of the answers in one message, or it learns to ask for one at a time.
        const results: AssistantBlock[] = []
        for (const block of asked) {
            const name = String(block['name'])
            const { input, carried } = this.withUsual(name, block['input'])
            const call = `${name} ${JSON.stringify(input)}`
            if (LOOKS.test(name) && had.has(call)) {
              results.push({ type: 'tool_result', tool_use_id: block['id'], content: LOOKED })
              continue
            }
            if (LOOKS.test(name)) had.add(call)
            // What was there before may not be as it was.
            else had.clear()
            const { text: at, failed, later } = this.tools()(name, input)
            // What really became of it, and not that it was asked for.
            const became = later === undefined ? at : await later
            if (signal.aborted) return
            const text = failed === true ? became : `${became}${carried}`
            const did = failed === true ? null : happened(name, input, became)
            if (did !== null) this.threads.touched(did)
            if (did?.made === true) {
              this.threads.used(input as Readonly<Record<string, unknown>>)
              // "It" is what was just made, and no longer what it was made from.
              if (did.now !== undefined && this.talk.cards.get(did.now)?.kind === 'document') this.seen = []
            }
            const found = failed === true ? [] : documentsIn(name, text, this.seeing ?? '')
            if (found.length > 0) this.seen = found
            const isUp = this.seeing !== null && found.length > 0 && this.putUp(found)
            results.push({ type: 'tool_result', tool_use_id: block['id'], content: this.under(isUp ? `${text}\n${ON_SCREEN}` : text), ...(failed === true ? { is_error: true } : {}) })
        }
        this.say(results)
      }
    } catch (cause) {
      if (signal.aborted) return
      reason = cause instanceof NoAnswer ? cause.reason : cause instanceof TookTooLong ? 'slow' : 'failed'
      if (!(cause instanceof NoAnswer)) console.warn('The assistant did not answer:', cause)
    }
    this.change({ busy: false, saying: '' })
    this.add({ kind: 'problem', id: this.id('problem'), reason, again: ['unreachable', 'slow', 'failed', 'not_made', 'too_often', 'busy', 'rounds'].includes(reason) })
  }

  // --- What a person does with a card ------------------------------------------

  /** The price it went at before, put in by a tap and by nothing else (Rule #3). */
  usePrice(cardId: string, lineId: string): void {
    const card = this.talk.cards.get(cardId)
    if (card?.kind !== 'document') return
    const lines = card.lines.map((line) => {
      if (line.id !== lineId || line.offer === undefined) return line
      const { offer, ...rest } = line
      this.notes.push(`On ${cardId} the person put in the last price of "${line.description}": document_id ${offer.documentId}, line_id ${offer.lineId}.`)
      return { ...rest, baseMinor: offer.unitPriceMinor, from: offer }
    })
    const changed: DocumentCard = { ...card, lines }
    this.change({ cards: new Map([...this.talk.cards, [cardId, changed]]) })
  }

  /** Where the customer is, written on the card itself. */
  address(cardId: string, customerAddress: string): void {
    const card = this.talk.cards.get(cardId)
    if (card?.kind !== 'document') return
    this.change({ cards: new Map([...this.talk.cards, [cardId, { ...card, customerAddress }]]) })
  }

  /** VAT, tax withheld and discount, written on the card itself. */
  rates(cardId: string, rates: Pick<DocumentCard, 'discountRatePpm' | 'taxRatePpm' | 'whtRatePpm'>): void {
    const card = this.talk.cards.get(cardId)
    if (card?.kind !== 'document') return
    const changed: DocumentCard = { ...card, ...rates }
    const start = `On ${cardId} the person set the rates themselves:`
    const at = this.notes.findIndex((note) => note.startsWith(start))
    if (at !== -1) this.notes.splice(at, 1)
    this.notes.push(`${start} VAT ${(changed.taxRatePpm ?? 0) / 10_000}%, withholding tax ${(changed.whtRatePpm ?? 0) / 10_000}%, discount ${(changed.discountRatePpm ?? 0) / 10_000}%.`)
    this.change({ cards: new Map([...this.talk.cards, [cardId, changed]]) })
  }

  /** `another` is that one just like it is there, and they want this one too. */
  async confirm(cardId: string, another = false): Promise<void> {
    const card = this.talk.cards.get(cardId)
    const entry = this.talk.entries.find((each) => each.id === cardId)
    if (card === undefined || entry?.kind !== 'card' || entry.state !== 'shown') return
    this.entry(cardId, { state: 'saving', problem: undefined, there: undefined })
    // One after another: five cards for one new buyer add that buyer once.
    const done = await this.alone()
    try {
      const saved = await saveCard(this.desk(), card, another)
      if (saved === null) throw new CannotSave('gone')
      this.saved.set(cardId, saved.id)
      this.entry(cardId, { state: 'saved', saved })
      this.answered()
      this.threads.touched({ on: [cardId], now: saved.id, made: saved.kind === 'document', did: saved.kind === 'document' ? 'saved as a draft' : 'saved' })
      this.notes.push(`The person pressed the button on ${cardId}. It is saved: ${saved.kind}_id ${saved.id}, ${saved.name}${saved.kind === 'document' ? ', a draft, with no number until it is issued' : ''}.`)
      // Behind it, so that it is there when they want it.
      if (saved.kind === 'document') {
        this.seen = [saved.id]
        this.pdf(saved.id)
      }
    } catch (cause) {
      if (cause instanceof MadeAlready) {
        const { document } = cause
        this.entry(cardId, { state: 'shown', there: { kind: 'document', id: document.id, name: this.name(document) } })
        this.notes.push(`${cardId} was NOT saved: there is one like it already, ${this.name(document)}, document_id ${document.id}. The person is being shown that one.`)
        return
      }
      this.entry(cardId, { state: 'shown', problem: this.whyNot(cause) })
    } finally {
      done()
    }
  }

  // --- Whether it goes in Requests --------------------------------------------

  /** Asked once: not again after a no, nor over what is in there already. False when there is nothing to ask. */
  askFor(fileIds: readonly string[], wanted = false): boolean {
    const [first = ''] = fileIds
    if (this.requestOfFile.has(first) || this.isLost(first)) return false
    const there = this.alreadyIn(first)
    if (there?.sure === true) {
      this.isThere(first, there.request)
      return false
    }
    if (!wanted && this.left.has(first)) return false
    if (!this.talk.asks.some((ask) => ask.fileIds.includes(first)))
      this.change({ asks: [...this.talk.asks, { id: this.id('ask'), fileIds, ...(wanted ? { wanted } : {}), ...(there === undefined ? {} : { into: titleOf(there.request) }) }] })
    return true
  }
  /** The very file, the very words, or the same enquiry in another file (owner, 30 Dec 2026). */
  private alreadyIn(fileId: string): Held | undefined {
    const file = this.files.get(fileId)
    if (file === undefined) return undefined
    const all = together(this.around.actions.now())
    const { print } = file
    const same = print === undefined ? undefined : all.find(({ pages }) => pages.some((page) => page.fingerprint === print))
    if (same !== undefined) return { request: same, sure: true }
    return file.text === '' ? undefined : heldAlready(paperIn(file.text), all)
  }
  /** Said, and not put in a second time. What is said of it next is about the one that is there. */
  private isThere(fileId: string, request: RequestRecord): void {
    this.requestOfFile.set(fileId, request.id)
    this.threads.touched({ on: [fileId], now: request.id })
    this.notes.push(`${fileId} is in ${isOrder(request) ? 'the purchase orders' : 'Requests'} already: request_id ${request.id}, ${titleOf(request)}. It was not added again.`)
    this.add({ kind: 'kept', id: this.id('kept'), saved: { kind: 'request', id: request.id, name: titleOf(request) }, before: true })
  }
  inRequests(fileId: string): boolean {
    return this.requestOfFile.has(fileId)
  }
  /** Copied into the box, and it reads like a customer's. */
  askAbout(copied: string): void {
    const words = this.asked(copied, copied)
    if (words !== null) this.askFor([this.words(words).id])
  }
  /** The words themselves, where it is words that are asked about. */
  wordsOf(ask: Ask): string | undefined {
    const file = this.files.get(ask.fileIds[0] ?? '')
    return file?.typed === true ? file.text : undefined
  }

  /** Yes, put it in Requests, by this name. It is not asked again, nor kept twice. `more` is that something is still being said of it. */
  async keep(askId: string, name: string, more = false): Promise<void> {
    const ask = this.talk.asks.find(({ id }) => id === askId)
    if (ask === undefined || ask.busy === true) return
    const change = (with_: Partial<Ask>): void => this.change({ asks: this.talk.asks.map((each) => (each.id === askId ? { ...each, ...with_ } : each)) })
    change({ busy: true, problem: undefined })
    // After a card being saved, which may be keeping the very same thing.
    const done = await this.alone()
    try {
      const request = await keepFiles(this.desk(), ask.fileIds, ask.into === undefined ? name : undefined)
      if (request === undefined) throw new CannotSave('gone')
      this.seen = [request.id]
      this.threads.touched({ on: ask.fileIds, now: request.id, did: `kept as request ${titleOf(request)}` })
      this.notes.push(`The person added ${ask.fileIds.join(', ')} to Requests: request_id ${request.id}, ${titleOf(request)}.`)
      if (!more) this.change({ files: this.talk.files.filter(({ id }) => !ask.fileIds.includes(id)) })
      else if (this.wordsOf(ask) !== undefined) this.about(request.id)
      this.answered()
    } catch (cause) {
      change({ busy: false, problem: this.whyNot(cause) })
    } finally {
      done()
    }
  }
  /** No, and it is not asked about again. */
  leave(askId: string): void {
    for (const id of this.talk.asks.find(({ id }) => id === askId)?.fileIds ?? []) this.left.add(id)
    this.change({ asks: this.talk.asks.filter(({ id }) => id !== askId) })
    this.notes.push('The person does not want that added to Requests.')
  }
  /** What is in Requests by now, by whichever button, is said in the chat and not asked about. */
  private answered(): void {
    const all = together(this.around.actions.now())
    for (const ask of this.talk.asks) {
      const request = all.find(({ id }) => id === this.around.homeOf(this.requestOfFile.get(ask.fileIds[0] ?? '') ?? ''))
      if (request === undefined) continue
      this.change({ asks: this.talk.asks.filter(({ id }) => id !== ask.id) })
      this.add({ kind: 'kept', id: this.id('kept'), saved: { kind: 'request', id: request.id, name: titleOf(request) } })
    }
  }
  /** One that is in Requests, quoted from where it says so. */
  async quote(requestId: string): Promise<void> {
    if (this.talk.busy) return
    this.about(requestId)
    await this.send(this.around.strings.assistant.quoteSaid)
  }

  private whyNot(cause: unknown): string {
    const { assistant: words } = this.around.strings
    if (cause instanceof CannotSave) return cause.why === 'gone' ? words.gone : words.movedOn
    return words.failedToSave.replace('{reason}', cause instanceof Error ? cause.message : String(cause))
  }

  private desk(): Desk {
    const { actions, take, takeText, call, homeOf } = this.around
    return {
      homeOf,
      alreadyIn: (id) => this.alreadyIn(id),
      actions,
      take,
      takeText,
      call,
      calledSoFar: (ids) => this.calledSoFar(ids),
      wordsOf: (id) => {
        const file = this.files.get(id)
        return file?.typed === true ? file.text : undefined
      },
      fileOf: (id) => (this.isLost(id) ? undefined : this.files.get(id)?.file),
      requestOfFile: this.requestOfFile,
      conversation: this.conversation,
      nameOf: (document) => this.name(document),
      log: (action) => this.log(action),
    }
  }

  private log(action: Parameters<typeof logAction>[1]): void {
    logAction(this.companyId, action)
  }
  private reference(document: DocumentRecord): string {
    const { profile, actions } = this.around
    const { documents, company } = actions.now()
    return shownReference({ documents, prefixes: company?.numberingPrefixes, profile, deviceId: deviceId() }, document).text
  }
  private name(document: DocumentRecord): string {
    return document.status === 'draft' ? draftName(document, this.around.actions.now().customers) : this.reference(document)
  }
  private nameOf(documentId: string): string {
    const document = this.around.actions.now().documents.find(({ id }) => id === documentId)
    return document === undefined ? documentId : this.name(document)
  }

  /** Its PDF as the document stands now; made once until the document changes. */
  /** Only of what is kept: a card nobody saved has no document, and so no file. */
  pdf(documentId: string): Promise<SharedFile> {
    const { actions, profile, strings, today } = this.around
    const data = actions.now()
    const record = data.documents.find(({ id }) => id === documentId)
    if (record === undefined) return Promise.reject(new CannotSave('gone'))
    const context = { profile, strings, today: today() }
    const page = pageOf(data, record, context)
    // Everything printed on it, so that one made before the customer's address changed is made again.
    const print = JSON.stringify([page, record.issuedReference])
    const held = this.pdfs.get(documentId)
    if (held?.page === print) return held.file
    const file = pdfOf(page, record, context)
    this.pdfs.set(documentId, { page: print, file })
    file.then(
      () => {
        // One line for each document, however often it is drawn again.
        if (this.madePdf.has(documentId)) return
        this.madePdf.add(documentId)
        this.log({ did: 'pdf_made', subjectType: 'document', subjectId: documentId, label: this.name(record) })
      },
      // Tried afresh the next time it is wanted.
      () => this.pdfs.delete(documentId),
    )
    return file
  }
}

let chat: Chat | null = null
globalThis.document?.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') chat?.putDown()
})
unsavedIs(() => (chat?.unsaved().length ?? 0) > 0)
talkingIs(() => {
  const now = chat?.now()
  if (now === undefined || chat === null) return false
  if (now.busy || now.files.length > 0 || chat.unsaved().length > 0) return true
  // Left alone this long it is over, and does not hold back a new version for days.
  return now.entries.length > 0 && Date.now() - chat.movedAt < OVER_MS
})

/** The one conversation there is, for this business and no other. */
export function chatFor(companyId: string, around: Around): Chat {
  if (chat?.companyId !== companyId) {
    chat?.end()
    chat = new Chat(companyId, around)
  }
  chat.around = around
  return chat
}
/** Somebody has signed out: what was said is not for whoever is next. */
export function forgetChat(): void {
  chat?.end()
  chat = null
}
