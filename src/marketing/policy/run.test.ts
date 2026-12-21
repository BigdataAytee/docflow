/**
 * `npm run policy` — the report, printed, with an exit code that means it.
 *
 * Built first, because `checks.ts` will not grant the test-only destination
 * exemption without a build to check it against: an exemption nobody verified
 * is the same as no check.
 *
 * NOTHING HERE MAY DEPEND ON TODAY'S DATE, and that cost a green suite to
 * learn. This file used to assert `unconfirmed.length > 0` against the real
 * clock — true while the recorded answers were inside their 30-day window,
 * and false the moment they aged out, which happened on an ordinary morning
 * with no code change behind it. The expiry is the module WORKING: a stale
 * answer is supposed to stop counting. A test that goes red for that is
 * asserting the calendar, not the gate.
 */

import { describe, expect, it } from 'vitest'

import { policyReport, reportOf } from './report'
import { ANSWERS, ANSWER_VALID_DAYS } from './questions'

describe.runIf(process.env.POLICY === '1')('Reporting store-policy readiness', () => {
  it('prints the report and says NOT verified', () => {
    const report = policyReport()
    console.log(reportOf(report))

    // Not an assertion about today's rules — an assertion about what is
    // outstanding. The day somebody confirms the answers, or builds account
    // deletion, this fails and is updated, which is the whole idea.
    expect(report.verified).toBe(false)

    // No failing checks. The account-deletion one failed from the day it was
    // written until the flow was built, which is exactly what it was for.
    expect(report.checks.filter((check) => !check.passed).map((check) => check.check)).toEqual([])

    // Something is genuinely outstanding, wherever it has landed. Which
    // bucket a question sits in depends on how old its answer is; THAT there
    // is unfinished business does not.
    expect(
      report.open.length + report.blocked.length + report.unconfirmed.length,
      'the report claims nothing is outstanding while it also says not verified',
    ).toBeGreaterThan(0)

    expect(report.blocked.length, 'account deletion stopped being blocked').toBeGreaterThan(0)
  })

  /**
   * The thing the old clock-bound assertion was really protecting: that the
   * recorded answers reach `unconfirmed` at all — that they are shaped right,
   * matched to their questions, and carry no `confirmedBy`. §U wants a person
   * at submission time; a machine that fetched the page is a citation, not a
   * signature.
   *
   * Asked AT THE DATE THEY WERE READ, so it says something about the answers
   * instead of about how long ago they were read.
   */
  it('has answers that nobody has yet stood behind', () => {
    const readAt = [...ANSWERS].map((answer) => answer.readAt).sort()[0]
    expect(readAt, 'no answers are recorded at all').toBeDefined()

    const whenRead = new Date(`${readAt!}T00:00:00Z`)
    const report = policyReport(whenRead)

    expect(report.unconfirmed.length, 'an answer read that day did not count').toBeGreaterThan(0)
    expect(
      report.unconfirmed.every((entry) => entry.answer.confirmedBy === undefined),
      'a confirmed answer is sitting in the unconfirmed list',
    ).toBe(true)
  })

  /**
   * And the answers are stale TODAY, said out loud rather than discovered by a
   * failing assertion. This is the signal somebody needs to act on: the store
   * rules want re-reading before submission.
   */
  it('reports how stale the recorded answers are', () => {
    const report = policyReport()
    const expired = report.open.filter((entry) => entry.why === 'answer expired')
    if (expired.length > 0) {
      console.log(
        `\n${expired.length} answers have aged past ${ANSWER_VALID_DAYS} days and need ` +
          're-reading before submission.',
      )
    }
    // No assertion on the count: both answers are legitimate states, and a
    // test that demanded one would go red for the passage of time again.
    expect(report.open.every((entry) => entry.why !== undefined)).toBe(true)
  })
})
