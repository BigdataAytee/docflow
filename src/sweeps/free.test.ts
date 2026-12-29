/** NOTHING TO PAY, AND NOTHING THAT EXPIRES (owner, 29 Dec 2026): no words that ask for it, and no code that could. */
import { describe, expect, it } from 'vitest'

import { stringsFor } from '../domain/locale/data/strings'

const PAYWALL = /\b(DocFlow Pro|part of Pro|upgrade (your|to)|free trial|days free|manage plan|see the plan|restore purchases|per month|a month|your plan|billing issue|renews?|lapsed)\b/i
const ASKS = /['"`](subscriptions|entitlements)['"`]|features\/billing|domain\/billing|isPro\b|validUntil: string\n.*graceUntil/
const code = import.meta.glob(['../**/*.{ts,tsx}', '../../worker/*.ts', '!../**/*.test.{ts,tsx}', '!../marketing/policy/**'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>

describe('the app is free, all of it', () => {
  it('never says a word about a plan', () => {
    const said = JSON.stringify(stringsFor('en'))
    expect(said.length).toBeGreaterThan(10_000)
    expect(PAYWALL.exec(said)?.[0]).toBeUndefined()
  })
  it('has nothing that reads what somebody paid for', () => {
    expect(Object.keys(code).length).toBeGreaterThan(200)
    expect(Object.entries(code).filter(([, text]) => ASKS.test(text)).map(([path]) => path)).toEqual([])
  })
})
