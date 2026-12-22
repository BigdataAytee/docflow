# DocFlow — where the build is

**Snapshot: 22 December 2026 · branch `phase-4-native-v6csjx` · HEAD `aa87ccd`**

*Paste or upload this file into a Claude chat to bring it up to speed. It is a
summary, not the authority: `DocFlow-Build-v6-Complete.md` (§A–§X) is the
authority, `PLAN.md` is the full running record, and `CLAUDE.md` holds the
rules. Where this disagrees with any of them, they win.*

---

## In one paragraph

Every screen is built, routed and walked in a browser. `npm run verify` is
green at **3,556 tests across 210 files**; thirty-three migrations exist and
0001–0029 are applied on the remote. What is left is almost entirely things
code cannot do from here: a physical phone, a deploy's gate run, store
accounts, a dashboard switch, and six business facts only the owner knows.
**No phase is waiting on more code being written.**

---

## Phase board (§Q)

| Phase | What | State |
| --- | --- | --- |
| 0 | Spikes, reconciliation | in progress — PLAN reconciled 22 Dec; spikes need devices |
| 1 | Foundation | code complete, **gate not passed** — 2 of 4 clauses unverifiable here |
| 2 | Core offline app | code complete and routed — **gate needs a device** |
| 2.5 | Remaining improvements | **gate passed** |
| 3 | Sync | code complete — verified at logic level |
| 4 | Native polish | in progress — splash and icons still Capacitor defaults |
| 5 | Web + public links | part built — **0 of 3 gate clauses proven**, needs the deploy's gate run |
| 6 | Local AI + logo | part built — engines, ports and the review gate ship; **no logo engine**; gate needs devices |
| 7 | Admin, hardening, launch | mostly built, **gate not passed** |

---

## What happened in the last twelve commits (21–22 Dec)

| Commit | What |
| --- | --- |
| `4f5a9e6` | Two tests were asserting the calendar: policy answers expire at 30 days and the suite read the real clock |
| `a29a4b6` | Home's two round buttons open the §N review gate — what the phone HEARD above what was extracted |
| `15d6185` | First browser walk: every store screenshot showed two different totals; Save landed on a step that could not fix it |
| `827b903` | The gallery entry §N keeps for a browser, and the heard customer name reaching its draft |
| `91ffab1` | Bank transfer and cash on delivery became full-width rows like the nine below them |
| `e823757` | The contrast sweep was measuring at 1 device pixel — 188 findings, **no colour in the app at fault** |
| `52e62e8` | A list row reflows at 200% text instead of shrinking its own reference away |
| `67ff5a2` | PLAN.md reconciled after eleven commits of drift |
| `1cc4c0d` | Second walk: a cancelled follow-up still named as the balance's home; Path B printing money that never arrived |
| `d042e1f` | Decision 280 — a stated figure stands |
| `dd52b18` | The Review preview called the goods total "Received" before anything was |
| `aa87ccd` | PLAN note |

Two of those were money defects that no test could reach, both found by
walking the app rather than by a guard:

* **A cancelled balance follow-up** was still named by the original invoice —
  "The balance of this is billed on INV-0004" beside "Invoice the balance",
  the offer appearing precisely because the app knew that document had
  stopped asking. After a second part payment the banner named the *replaced*
  follow-up while the debt had moved on.
* **Path B printed ₦100,000 received when ₦60,000 was typed**, purely from
  opening the Totals step. Skipping the step printed the right figure.

---

## What is left, grouped by who can do it

### Needs a physical phone (nothing else blocks these)

1. The Phase 2 gate: the airplane-mode walk — create → invoice → sixteen
   designs → issue → PDF → share → part payment → receipt → signed delivery →
   region switch → force-kill → recover.
2. Both themes at low screen brightness.
3. One PDF of each type opened in the phone's own viewer.
4. Android's high-contrast switch (not the same setting as
   `prefers-contrast: more`, which is measured here).
5. The hardware Back button, the gesture bar, and the Android status bar.

### Needs the owner (minutes each, and some are blocking launch)

* **Six business facts** are blank — `LEGAL_ENTITY_NAME`,
  `REGISTERED_ADDRESS`, `SUPPORT_EMAIL`, `GOVERNING_LAW`, `PRO_PRICE`,
  `EFFECTIVE_DATE`. They go in `legal/values.json`; `npm run policy:check`
  prints each with why it cannot be guessed, and the site refuses to publish
  a page still missing one.
* **Sign-in rate limiting is off at the provider.** Verified three ways:
  thirty-five wrong passwords against a real confirmed account, from one
  address, none refused. There is no fix in this repository — the control is
  Supabase's.
* **CAPTCHA**: the client half is built and inert; it needs the dashboard
  switch and a site key.
* **`frame-ancestors` and HSTS**: generated and shipped in `dist/_headers`;
  one act by whoever owns the web host.
* **Flutterwave's two mark files**, and five providers still on lettered
  badges (MTN MoMo, M-Pesa, Wave, OPay, PalmPay).
* **Fourteen policy answers** have aged past thirty days and need re-reading
  before store submission. Current roster: 23 unread, 17 blocked, 6 facts
  blank.

### Needs a deploy run

* Phase 5's gate — cross-device visibility, token behaviour per §P, one
  payment per event. The deploy happened on 15 Sep; the gate run that turns it
  into a result has not been done. Deployed is not verified.
* `0032_payment_links` and `0033_balance_statement` are on disk and this
  repository has never recorded whether they are applied. Check
  `supabase migration list` before any claim that the schema is in sync.

### Known and deliberately not done

* **The logo engine** (§O) — the Create control ships disabled with the reason
  beside it and a working Upload next to it.
* **Admin** — needs server-enforced permissions.
* **FR / ES / AR** — no complete catalogue, and no non-working language
  toggle ever ships.
* Three native modules are written and called from nowhere: `wireBackButton`,
  `createNativeSharePort`, `readContacts`. Android's back button exits the app
  from any screen.

---

## The rules this build will not trade away

1. **Simplicity first.** Nothing harder than the legacy app; no new required
   fields, ever.
2. **Offline is the product.** Create, view, PDF, share and record a payment
   all work in airplane mode.
3. **Money is never inferred.** Integer minor units, payments are ledger
   records, balances are computed. No floats anywhere.
4. **One word everywhere.** Type names resolve only through
   `src/domain/locale` — a hardcoded "Invoice" in UI or PDF code is a lint
   failure.
5. **Issued documents are immutable.** Corrections are void / credit /
   reissue.
6. **Documents are never hostage.** A lapsed subscription never blocks
   viewing, sharing or exporting. Export is free forever.

---

## Numbers you can check

| Thing | Value | How |
| --- | --- | --- |
| Tests | 3,556 passed, 25 skipped, 210 files | `npm run verify` |
| Source files | 522 under `src/` | — |
| Migrations | 33 written, 0001–0029 applied | `supabase migration list` |
| Browser sweeps | six, all green | `npm run sweep:contrast` etc. |
| Store-policy roster | 23 unread · 17 blocked · 6 blank | `npm run policy:check` |

```bash
npm run verify        # typecheck → lint → build → policy → tests
npm run test:tail     # the suite, last 30 lines, exit code intact
npm run sweep:contrast        # + pdfsizes, homecards, largetext,
                              #   responsive, screenreader (each needs a browser)
CHROMIUM_PATH=/opt/pw-browsers/chromium npm run sweep:contrast   # in a container
```

Two cautions worth carrying into any new session:

* **Never pipe a test or build command through `tail`, `head` or `grep`** — a
  pipeline reports the LAST command's status, so a suite with fifteen failures
  exits 0. This has already happened once here.
* **A fixture proves a guard detects a shape; only a mutation proves it
  detects the bug.** Every guard in this repository has been reverted-against.
