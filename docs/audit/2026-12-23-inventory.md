# What works and what doesn't: DocFlow, 23 December 2026

## After the sweep

The rest of this page is the state BEFORE the fixes, kept as it was reported.
Since then:

**What "works" means here:** seen working in desktop Chromium, on this build
machine and in CI, at a phone's screen size. Pictures were drawn by the test and
speech was a recording fed in as the microphone. **Nobody has seen any of it
work on a phone.** "On the device" means no picture or sound is sent away, not
that a phone was tried.

* **Items 1-8 are fixed**, and so is every gap marked in "Is everything
  connected?". Tests cover them. The main guards were seen to fail with the
  fault put back; the commit messages name which. Not every one was.
* **Buttons that did nothing** now work or are hidden. `npm run test:buttons`
  presses every control on every screen.
* **Lines, customers, saved items, expenses and drafts** can be changed and
  deleted. A payment recorded by mistake can be taken back.
* **PDFs are real files**, made on the device, with words that can be copied.
* **Voice works in that browser**, offline too, after one 58 MB download, and
  nothing said is sent anywhere. Not tried on a phone.
* **Setting up** carries on after a reload.
* **A saved document shows three buttons and More.** An invoice had eight, one
  of them twice. What cannot be done now is not shown.
* **The "Your question" box** on Business is hidden: nothing could answer it.

### What the microphone gets right

30 orders read out by five computer voices (not Nigerian ones), heard by the
model that ships. Every number was right in 25. Names were often misspelled,
so saved customers that sound alike are offered. Wrong numbers looked like
"putty bags" for "twenty bags"; a price left without a line is shown as a
warning. A model twice the size got 26 or 27, for twice the wait and 36 MB
more. Not yet tried: real voices, a real phone, a noisy shop.

### Still open

* Real phone: camera, microphone, Safari and speed have not been tried.
* Waiting on a decision: what Pro costs and how it is bought, the online
  account and sync, public links (they need the account), app lock, CSV import,
  restoring a backup, the logo maker, typing any question on Business.
* The privacy page and terms still have blanks only you can fill in.
* French, Spanish and Arabic wait for a native speaker.

---

The state of the app right after the move to the web, before any sweep fixes.
Checked by opening the finished site in a real browser, using it the way a
trader would, closing the browser and opening it again; by pressing 282
controls on 35 screens; and by comparing the code with the v6 spec.

Not checked: a real phone, a real camera, or an online account.

## Fix first: these lose something or say something untrue

| # | What happens | Kind |
| --- | --- | --- |
| 1 | **Bank details can lose the account number.** Fill the three boxes quickly and one save overwrites another. The invoice then prints the bank and the name with no number. | Partly working |
| 2 | **"Export all my data" says "Exported" and no file appears.** With no share sheet it copies text to the clipboard and still names a file. This is the only backup. | Partly working |
| 3 | **"Share PDF" sends no PDF.** No PDF is ever made. Only a text message goes out. | Declared, not wired |
| 4 | **Money late is counted twice in Business.** ₦50,000 invoiced and ₦20,000 paid showed ₦60,000 not yet due; Home correctly said ₦30,000. "What sells best" doubled too. | Partly working |
| 5 | **A line on a document cannot be edited.** A quotation made from a request arrives with every price at ₦0.00, and the only way to price it is to delete each line and type it again. | Missing |
| 6 | **"Record a payment" and "Chase this money"**, the two big buttons on an invoice, open "Cancel this document" instead. The ones that work are lower down. | Declared, not wired |
| 7 | **A payment recorded by mistake cannot be undone.** The app tells you to reverse it and has no button for it. | Declared, not wired |
| 8 | **WhatsApp "Chat" opens the wrong number.** 0803... is sent as typed, without 234. | Partly working |

## Buttons that do nothing

| Button | Where |
| --- | --- |
| Duplicate as Rev 2 (top) | Quotation. "Make Rev 2" below it works |
| Ask them to accept (top) | Quotation. "Copy a link" below it opens |
| Copy a link to accept / to sign | Makes a link nobody else can open: there is no server behind it without an account |
| Say it out loud | Home. Always answers "this browser cannot do this" |
| Create with AI | Company & logo, always grey. 20-idea logo maker is written, never connected |
| Manage plan, Restore purchases | DocFlow Pro, always grey. There is nothing to buy |
| Add (label, with nothing typed) | Customer page |

## Everything else, by area

**Working** = done from start to finish, in the real browser unless marked *(tests)*.

| Area | Working | Partly / not wired / missing |
| --- | --- | --- |
| **Setting up** | Name, country, straight to Home; survives a restart | Reloading half-way starts again |
| **Home** | Outstanding, Received this month, counts, needs attention, logo and name update | Search shows ₦0.00 for a draft worth ₦50,000. "1 invoices" |
| **Invoices** | Create, issue, number, list, part payment, balance bill, credit, cancel, repeat *(tests)* | Items 3-7 above |
| **Quotations** | Create, record their answer, turn into an invoice or waybill, Rev 2 | Never says which invoice it became |
| **Receipts** | Made from a payment, names its invoice and opens it, void and reissue | |
| **Waybills** | Create, send out, sign on the phone, photo *(tests)*, no money shown | |
| **Designs** | All 16, colours, logo on/off | |
| **Customers** | Add, balance, history, labels, notes, statement | **Edit: missing.** Delete: missing. With no phone at first, one can never be added. Statement cannot be shared |
| **Chasing money** | The message, softer and firmer, with your bank details | **No button sends or copies it** |
| **Payments** | Record, moves every balance once | Undo: missing (item 7) |
| **Saved items** | Builds itself, suggests, last price | Edit and delete: missing |
| **Expenses** | Add, moves Kept | Edit and delete: missing |
| **Business** | In, Out, Kept, six months, four ready questions | Item 4. Typing your own question: the code behind it is not connected |
| **Scan** | **Fixed in this conversion.** Camera or gallery, read on the device, checked, into a draft, offline | English, clean print only. Crumpled paper and handwriting not measured |
| **Voice** | | **Nothing behind it.** Next to be built |
| **Requests** | Already built: drop a picture, it is read, search every word, turn into a quotation, linked both ways, delete *(tests)* | Item 5 when pricing it |
| **How you get paid** | Bank, cash, Paystack, Flutterwave, MoMo and others, printed on invoices | Item 1. Details typed but switched "Off" still print |
| **Tax, logo, signature, numbering, dark mode** | Yes | Numbering and payment links share item 1's fault *(same code, not reproduced)* |
| **Language** | English, with each country's own words | French, Spanish, Arabic waiting for a native speaker's check, so not offered |
| **Works offline** | **New.** Opens, scans, saves with the server switched off | Not in an online account, see below |
| **Drafts** | Saved as you type | Opening "+ New" and leaving keeps an empty draft. **Drafts cannot be deleted** |
| **Import** | | Customer list from a file (CSV) and restoring a backup: written, never connected |
| **App lock** | | Written, never connected |
| **Plans and billing** | Everything is free and nothing is locked | No way to buy. Unlock screens never shown |
| **Online account, two phones** | Sign-in and separation between businesses *(tests)* | **Needs a connection for everything**, and the sync code is not connected. The three newest database changes have not been applied |
| **Public links** | Rules and server code *(tests)* | Need the online account |
| **Help, privacy, terms** | Shown | Blanks to fill in (your address, support email, law). Terms still describe app-store billing |

## Is everything connected?

One customer, one invoice, a part payment, a receipt, a quotation turned into
an invoice, a waybill, an expense and a request, followed everywhere.

| Change | Home | Lists | Customer | Business | Search | Printed page | After a restart |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Invoice issued | yes | yes | yes | yes | yes | yes | yes |
| Draft invoice | yes | yes | yes | n/a | **₦0.00** | yes | yes |
| Part payment | yes | yes | yes | **counted twice** | yes | yes | yes |
| Expense | n/a | n/a | n/a | yes | n/a | n/a | *not checked* |
| Business name, logo | yes | n/a | n/a | n/a | n/a | yes, new documents | yes |

| Link | There | Back |
| --- | --- | --- |
| Invoice and receipt | yes, from the payment | yes |
| Quotation and invoice | **no** | yes |
| Request and quotation | yes | **not shown** on a draft |
| Invoice and the bill for its balance | yes | yes |

## Order of repair

1. Items 1, 2, 4: money and backup.
2. Item 5 and editing in general: lines, customers, items, expenses, drafts, undoing a payment.
3. Item 3: a real PDF, made on the device.
4. Item 6 and every other dead button: made to work, or hidden. A guard presses every button from then on.
5. Voice.
6. The missing links, then guards for all of the above.

Left for you to decide, not started: what Pro costs and how it is bought, the
online account and sync, app lock, CSV import, the logo maker.
