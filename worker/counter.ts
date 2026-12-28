/**
 * The day's count, the owners' switches, and what each owner told the
 * assistant to do every time: the only things kept here.
 *
 * Cloudflare gives one account 10,000 Neurons a day, from midnight to midnight
 * UTC, and refuses past it. The count is ours, so that the app can say how much
 * is left and stop before it is told to. What Cloudflare says still wins:
 * `emptied` is its "none left", whatever was counted.
 *
 * Plain SQL over anything with `exec`, so the app's own tests drive it.
 */
export const A_DAY = 10_000
/** Questions one person may ask in a minute. A quotation is five or six. */
export const A_MINUTE = 30

export interface Sql {
  exec(query: string, ...values: (string | number)[]): { toArray(): Record<string, unknown>[] }
}
export type Switched = 'assistant' | 'pictures'

export class Counter {
  constructor(
    private readonly sql: Sql,
    private readonly now: () => Date = () => new Date(),
  ) {
    sql.exec('create table if not exists days (day text primary key, used integer not null)')
    sql.exec('create table if not exists asked (person text not null, minute text not null, times integer not null, primary key (person, minute))')
    sql.exec('create table if not exists switches (company text not null, what text not null, enabled integer not null, primary key (company, what))')
    sql.exec('create table if not exists told (company text primary key, words text not null)')
  }

  private day(): string {
    return this.now().toISOString().slice(0, 10)
  }
  used(): number {
    const [row] = this.sql.exec('select used from days where day = ?', this.day()).toArray()
    return Math.min(A_DAY, Number(row?.['used'] ?? 0))
  }

  /** Counts the most it could cost before it is asked. The day it is counted on, or why not. */
  take(person: string, most: number, unlimited = false): string {
    const day = this.day()
    const minute = this.now().toISOString().slice(0, 16)
    this.sql.exec('delete from asked where minute <> ?', minute)
    const [row] = this.sql
      .exec('insert into asked values (?, ?, 1) on conflict (person, minute) do update set times = times + 1 returning times', person, minute)
      .toArray()
    if (Number(row?.['times']) > A_MINUTE) return 'too_often'
    // Without a limit of ours, Cloudflare's own is the only one.
    if (!unlimited && this.used() + most > A_DAY) return 'spent'
    this.sql.exec('delete from days where day < ?', day)
    this.sql.exec('insert into days values (?, ?) on conflict (day) do update set used = used + excluded.used', day, Math.ceil(most))
    return day
  }
  /** What it did cost, in place of the most it could have. */
  settle(day: string, most: number, cost: number): number {
    this.sql.exec('update days set used = max(0, used + ?) where day = ?', Math.ceil(cost) - Math.ceil(most), day)
    return this.used()
  }
  /** Cloudflare says there are none left. */
  emptied(): void {
    this.sql.exec('insert into days values (?, ?) on conflict (day) do update set used = excluded.used', this.day(), A_DAY)
  }

  /** What the owner wants done every time, in their own words. */
  told(company: string): string {
    const [row] = this.sql.exec('select words from told where company = ?', company).toArray()
    return String(row?.['words'] ?? '')
  }
  tell(company: string, words: string): void {
    if (words === '') this.sql.exec('delete from told where company = ?', company)
    else this.sql.exec('insert into told values (?, ?) on conflict (company) do update set words = excluded.words', company, words)
  }

  /** On unless its owner said otherwise. */
  isOn(company: string, what: Switched): boolean {
    const [row] = this.sql.exec('select enabled from switches where company = ? and what = ?', company, what).toArray()
    return row === undefined || Number(row['enabled']) === 1
  }
  turn(company: string, what: Switched, on: boolean): void {
    this.sql.exec('insert into switches values (?, ?, ?) on conflict (company, what) do update set enabled = excluded.enabled', company, what, on ? 1 : 0)
  }
}
