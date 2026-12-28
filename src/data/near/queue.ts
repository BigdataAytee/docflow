/**
 * WHAT IS WAITING TO REACH THE ACCOUNT (owner, 28 Dec 2026). A change goes in
 * here, on the device, before it is shown, and leaves when the server has
 * answered (§M): closing the app, or a day with no signal, loses nothing.
 *
 * One at a time and in the order they were made. No answer means trying again,
 * further and further apart; a refusal takes the change off the screen and says
 * so, with what was typed still here to be tried again.
 */
import type { Standing } from '../repositories'
import { backoff, pause, unreached } from './reach'

export type Table = 'companies' | 'customers' | 'documents' | 'items' | 'expenses' | 'shares'
export interface Change {
  /** Its own key: sent twice, it is done once. */
  readonly key: string
  readonly table: Table
  readonly act: 'create' | 'update' | 'replace' | 'remove'
  readonly id: string
  readonly row?: object
}
export interface Refused {
  readonly change: Change
  readonly why: string
}
interface Held {
  readonly company: string
  readonly changes: readonly Change[]
  readonly failed: readonly Refused[]
}

export const WAITING_KEY = 'docflow.waiting.'
/** Longer than any read takes, so one that began before a change arrived cannot put it back. */
const REMEMBER_MS = 120_000

export type Send = (change: Change) => Promise<unknown>

/** JSON forgets a field that is there and empty, which is how a person clears one (§M). */
const EMPTIED = '\u0000emptied'
const written = (held: Held): string => JSON.stringify(held, (_, value: unknown) => (value === undefined ? EMPTIED : value))
const readBack = (value: unknown): unknown =>
  value === EMPTIED
    ? undefined
    : Array.isArray(value)
      ? value.map(readBack)
      : typeof value === 'object' && value !== null
        ? Object.fromEntries(Object.entries(value).map(([name, each]) => [name, readBack(each)]))
        : value

const locks = (): LockManager | undefined => (globalThis.navigator as Navigator | undefined)?.locks

export class Queue {
  /** A new one each time a business is opened, so what an earlier one left is found again. */
  private mine = ''
  private company: string | null = null
  private changes: Change[] = []
  private failed: Refused[] = []
  private done: { readonly change: Change; readonly at: number }[] = []
  private sending: Change | null = null
  private isRunning = false
  private free: (() => void) | null = null
  private readonly told = new Set<() => void>()
  private emptied: (() => void)[] = []
  private now: Standing & { readonly failed: readonly Refused[] } = { pending: 0, failed: [] }

  constructor(
    private readonly send: Send,
    private readonly storage: Storage = globalThis.localStorage,
  ) {}

  standing = () => this.now
  subscribe = (tell: () => void): (() => void) => {
    this.told.add(tell)
    return () => this.told.delete(tell)
  }

  /** For this business, with whatever a page that is closed left behind. */
  async open(company: string): Promise<void> {
    if (this.company === company) return
    this.free?.()
    this.company = company
    this.mine = `${WAITING_KEY}${Math.random().toString(36).slice(2)}`
    // Held while this page is open, so that no other one sends what it is sending.
    await this.hold(this.mine)
    if (this.company !== company) return
    for (const key of Object.keys(this.storage).filter((each) => each.startsWith(WAITING_KEY) && each !== this.mine)) {
      // Read again once its page is known to be gone: until then it was still sending.
      if (this.read(key)?.company !== company || !(await this.isLeft(key))) continue
      const left = this.read(key)
      if (left === null || this.company !== company) continue
      this.changes = [...left.changes, ...this.changes]
      this.failed = [...left.failed, ...this.failed]
      if (this.write()) this.storage.removeItem(key)
    }
    this.tell()
    void this.run()
  }
  /** Signed out: what is waiting stays on the device until they are back. */
  close(): void {
    this.company = null
    this.changes = []
    this.failed = []
    this.free?.()
    this.free = null
    this.tell()
  }

  /** False when this device has nowhere to keep it, and it has to be sent the ordinary way. */
  add(change: Change): boolean {
    if (this.company === null) return false
    const before = this.changes
    const last = before.at(-1)
    // Two changes to one thing are one, unless the first is on its way.
    const isSame = last !== undefined && last !== this.sending && last.act === 'update' && change.act === 'update' && last.table === change.table && last.id === change.id
    this.changes = isSame ? [...before.slice(0, -1), { ...change, row: { ...last.row, ...change.row } }] : [...before, change]
    if (!this.write()) {
      this.changes = before
      return false
    }
    this.tell()
    void this.run()
    return true
  }
  /** What a read has to have put on it: whatever had not arrived when it was asked for. */
  since(asked: number, table: Table): readonly Change[] {
    const late = this.done.filter(({ at }) => at >= asked).map(({ change }) => change)
    return [...late, ...this.changes].filter((change) => change.table === table)
  }
  /** Everything made before this moment has been answered. */
  async empty(): Promise<void> {
    if (this.changes.length > 0) await new Promise<void>((done) => this.emptied.push(done))
  }
  retry(): void {
    this.changes = [...this.failed.map(({ change }) => change), ...this.changes]
    this.failed = []
    this.write()
    this.tell()
    void this.run()
  }
  drop(): void {
    this.failed = []
    this.write()
    this.tell()
  }

  private async run(): Promise<void> {
    if (this.isRunning) return
    this.isRunning = true
    let tried = 0
    for (let change = this.changes[0]; change !== undefined; change = this.changes[0]) {
      const { company } = this
      this.sending = change
      try {
        await this.send(change)
        if (this.company !== company) break
        tried = 0
        this.done = [...this.done.filter(({ at }) => Date.now() - at < REMEMBER_MS), { change, at: Date.now() }]
        this.changes = this.changes.filter((each) => each !== change)
      } catch (cause) {
        if (this.company !== company) break
        if (unreached(cause)) {
          await pause(backoff(tried))
          tried += 1
          continue
        }
        console.warn('A change was refused:', cause)
        const why = cause instanceof Error ? cause.message : String(cause)
        // What was done to it afterwards cannot stand without it.
        const isOf = (other: Change): boolean => other.table === change?.table && other.id === change.id
        this.failed = [...this.failed, ...this.changes.filter(isOf).map((each) => ({ change: each, why }))]
        this.changes = this.changes.filter((each) => !isOf(each))
      }
      this.write()
      this.tell()
    }
    this.sending = null
    this.isRunning = false
    for (const done of this.emptied.splice(0)) done()
    // Something was added, or another business opened, as it finished.
    if (this.changes.length > 0) void this.run()
  }

  private tell(): void {
    this.now = { pending: this.changes.length, failed: this.failed }
    for (const each of this.told) each()
  }
  private read(key: string): Held | null {
    try {
      return readBack(JSON.parse(this.storage.getItem(key) ?? 'null')) as Held | null
    } catch {
      return null
    }
  }
  private write(): boolean {
    try {
      if (this.changes.length === 0 && this.failed.length === 0) this.storage.removeItem(this.mine)
      else this.storage.setItem(this.mine, written({ company: this.company ?? '', changes: this.changes, failed: this.failed }))
      return true
    } catch {
      return false
    }
  }
  private async hold(key: string): Promise<void> {
    await new Promise<void>((held) => {
      const manager = locks()
      if (manager === undefined) return held()
      void manager
        .request(key, () => {
          held()
          return new Promise<void>((free) => {
            this.free = free
          })
        })
        .catch(() => held())
    })
  }
  /** Whether the page that wrote it is gone. */
  private isLeft(key: string): Promise<boolean> {
    return locks()?.request(key, { ifAvailable: true }, (lock) => lock !== null) ?? Promise.resolve(true)
  }
}
