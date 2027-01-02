# CLAUDE.md — DocFlow

## Source of truth

`DocFlow-Build-v6-Complete.md` at the repo root is the single authority.
**Where this conflicts with DocFlow-Build-v6, v6 wins.** Where anything else —
PLAN.md, old code, a comment — conflicts with it, v6 wins there too. Read it
before non-trivial work; cite the section (e.g. §M) in PR descriptions.

**The one standing amendment (owner, 23 Dec 2026): DocFlow is a web app.** The
native shell is gone; `android/` and Capacitor are in git history. Where v6
says "on the phone", read "in this browser, on this device". Everything else in v6 stands,
except what the amendments below change: on-device engines, no silent cloud. The one thing given up
is encryption at rest, because a browser has nowhere to keep a key the page
could not also read.

**The second (owner, 23 Dec 2026, moved to Cloudflare 27 Dec 2026): what a
picture of an enquiry asks for is read online.** Signed in, a picture or a
scanned page added to Requests, or given to the assistant, goes to one of
Cloudflare's own models through the Worker (`worker/read.ts`), which answers who
asked, their reference, the deadline, where to, and each item with its number and
quantity. **It is offered, never saved**: it waits on the page
(`RequestPage.details`) until a person taps to use it, and what the picture does
not say is blank. Tesseract has one job, the searchable words of every page, on
the device, always. A PDF with its own words goes to neither. Where it cannot be
read (no account, switched off, the day's allowance gone) the page says so, and
the details are typed in or asked for again. The switches are in Settings → Data
& sync, and the privacy text says it. "Photograph a document" stays on the
device.

**The third (owner, 25 Dec 2026, moved to Cloudflare 27 Dec 2026): there is an
assistant, and it is online.** A chat on Home that works the app through a fixed
list of tools (`worker/tools.ts`). It asks one of Cloudflare's own models through
the Worker that serves the app (`worker/`, the `AI` binding in `wrangler.jsonc`).
**No other AI company, and no API key of any kind, anywhere in this project**; no
`assistant` function on Supabase. The tools run in the browser over the records
already there. None of them deletes, voids, issues, takes a payment or changes an
issued document (asked to, it shows a corrected copy: sixth amendment); the ones that write show a card, and only a person's tap saves (a contact alone saves itself: eighth amendment),
always as a draft. Totals come from `computeTotals`; a price is one somebody
said, one in a file, or one quoted before, and otherwise blank. Everything it
does is logged. The count of the day's Neurons is kept in the Worker and never
shown (owner, 28 Dec 2026). Sikky's own account has no limit of ours, only
Cloudflare's (`Person.unlimited`, from `companies.letterhead`, never from a name);
everybody else stops at the free 10,000 a day. It thinks first only
about something to be weighed (why, compare, should we), never before looking up, making or changing (`thinks`, `worker/rules.ts`; owner, 29 Dec 2026). What
the owner writes under "My settings" is kept in the Worker, told to it every time
(`instructed`) and counts as said; it never lifts a rule above. Old turns are not sent (ninth amendment).
**What is sent, to Cloudflare:** what somebody types to it, the words read off the
files they give it, and whatever its tools look up to answer, which includes
customers' names, contact details, documents, prices and what they owe.
Cloudflare does not keep it or learn from it. The privacy text says so
(`src/legal/inventory.ts`); a tool that returns something new to the
conversation means looking at that text again. The owner can switch it off for
the business. Without it nothing else changes. Speech is turned into words by
the browser (fourth amendment); only the words are sent.

**The fourth (owner, 26 Dec 2026): three things.**

* **Working with no connection is not required.** What works offline is kept (the
  whole app without an account; opening and what was already used), nothing new
  is built for it, and with an account the app needs a connection and says so.
  Losing somebody's work is still never allowed: "Saved" means saved.
* **Voice is the browser's own service** (Web Speech), and no model is shipped.
  The sound goes to the browser's maker, only after a tap on the microphone; the
  sheet and the privacy text say so. **It listens until the person finishes** (29 Dec 2026):
  a phone stops at every pause, so it is started again and the words added to
  (`src/features/capture/speech.ts`), until a tap, or 25 seconds of nothing.
* **The assistant's button is on Home even where it cannot answer**, and says
  plainly why. Switched off by the owner, it is not shown.

**The fifth (owner, 28 Dec 2026): three things.**

* **The Sikky design is Sikky Equipments Limited's own letterhead**, exactly as on
  their paper (`src/pdf/letterhead/`): their logo, office and strapline, and not the two
  delivery lines that closed a quotation (taken out by the owner, 28 Dec 2026). **Only their own account may use it, and there everything new starts on it**
  (`usualDesign`, `onUsual`), until another design is chosen: `companies.letterhead` says so, set
  in the database and never from the app (0044, `designsFor`). Only the word for the document changes, and
  who it is addressed to, which starts from the customer and can be written over
  (`deliveryAddress`, `src/domain/documents/addressed.ts`).
  Its invoice, receipt and waybill are laid out as theirs are: number, L.P.O.,
  date and TIN beside the address, both signatures, and on a bill the ruled table
  and the amount in words. The L.P.O. and TIN are lines of the terms
  (`src/domain/documents/particulars.ts`). **A name and address typed on that paper are
  the customer and where it goes** (owner, 29 Dec 2026: `onLetter.ts`, `letterParty.ts`):
  found in the book or added when it is saved, never asked for again, and never wiped by
  choosing the customer after. What is made from a document on it
  stays on it (`onPaper.ts`). **None of this is on any other design.**
* **An item from an enquiry goes on a document by a short name**
  (`src/domain/requests/naming.ts`), made only of the buyer's words. The request
  keeps all of them, and one tap puts them back. The assistant's lines are cut the
  same way, and a long line already on a draft is offered the short name.
* **The assistant makes a document from what it is told.** Nothing has to be in the
  records first: a customer, item or price nobody has saved is taken as said, and
  what was not said is blank. A customer with no address is asked about, on
  the card and in the chat, and never insisted on; the answer is kept with them. A
  copied-out specification is cut to a short name by the app, not left to the model.

**The sixth (owner, 28 Dec 2026): any document can be changed by telling the chat.**
`change_document` (`src/app/assistant/changing.ts`) works on a card, a saved draft
or anything issued, found by its number, its customer or "the last one": lines,
prices, customer, dates, terms, design, a waybill's driver and vehicle. What is
issued is still never touched: the chat shows a corrected copy
(`src/app/assistant/correct.ts`), a new draft with `supersedesId`, and the card,
the chat and the draft itself say to cancel the first before issuing it. There is
none for a bill with money received on it, one signed for, or a bill for a balance;
a receipt's amount, customer and day stay as its payment has them. A price or a
percentage is still one somebody said.

**The seventh (owner, 28 Dec 2026): whatever looks like a customer asking for
something, put in the chat, is asked about at once.** Files, pictures, and words
copied, typed or spoken: "Add it to your Requests?" (`src/app/assistant/enquiry.ts`,
worked out on the device, no question to the model). One tap keeps it, with only the customer's words on it; a no
is not asked again, and the same thing is never kept twice. What the owner tells
the assistant to do is not a request. The assistant offers the ones the app does
not notice (`create_request` with the words).

**And a document asked for is put on the screen by the app** (owner, 28 Dec 2026),
as the page it is, with its PDF: not read out in words, and not left to the model
(`src/app/assistant/claims.ts`). A document it says it made and did not is asked for
again, never announced.

**Nobody leaves the chat with a document unsaved without being asked** (owner,
28 Dec 2026): Back, the phone's Back, New chat, a button to somewhere else
(`src/app/LeavingChat.tsx`). Closing the tab can only be the browser's own question,
so it is written down on the device and asked about the next time. "Create it" stays:
nothing saves itself.

**The eighth (owner, 28 Dec 2026): a contact given to the chat saves itself.** A
business card, the foot of an email, a contact file, pasted words
(`src/features/contacts`, `src/app/assistant/contacts.ts`), or somebody named to
the assistant (`add_customer`). It is the one thing the chat writes without a tap,
because no money is in it: the card says what was saved, with Edit and Undo, and
what was not found is blank. The same phone or email is the same customer, who is
added to and named; a same name alone never has anything written over; nearly the
same name is said, or asked about, never decided. A contact file is read on the
device; a picture and pasted words go to Cloudflare as above, and are held to what
they say.

**The ninth (owner, 28 Dec 2026): the assistant keeps the thread.** Each document,
request or contact talked of is a thread the app keeps
(`src/app/assistant/threads.ts`), from what the tools and the person's taps really
did and never from what the model says it did. With each question goes a short
`<state>`: what was worked on last, what is set aside, what is wanted every time,
what was answered already, a line for each earlier message; and the last three
exchanges as they were said (`trim.ts`), never the whole conversation. "Back to
that quotation" goes back to it; where two fit it asks one short question. What
they want every time ("always", "from now on") is put on by the app, except a
markup, which is money: the assistant puts that on and says so. An unsaved card is
always in the state. The instructions and the tools are most of what a question
costs: a tool that another covers is not offered (`OFFERED`, `worker/tools.ts`).

**The tenth (owner, 29 Dec 2026): a request is called by the buyer's own number.**
The RFQ or PR number found on it is shown first, and is its name only once
somebody has said that is it, or put it right (`titleOf`, `src/domain/requests/title.ts`).
Where none is found they are asked for one, or for any name they like. In the
chat that is asked before it is kept (`NameField`); in Requests the file is kept
at once, as ever, and the request asks (`CallIt`, `toCall`). It can always be
left, it is asked once, and `REQ-0001` stays underneath and still finds it. That
it was answered is kept on a page (`RequestPage.called`), so no column was added.

**The eleventh (owner, 29 Dec 2026): that question is a pop-up over the chat, and
never a part of it** (`src/app/assistant/AskToKeep.tsx`): its number, which can be
put right, yes or no, one thing at a time, whichever way it came and when the
assistant offers it too. The chat only says what was kept, with "Quote it now".
**And every picture in Requests has a small button that makes its quotation**, in the
list and opened full screen (`nextStep.ts`, `useQuote.ts`): always a draft, no prices,
one however often it is tapped, "Open the quotation" once there is one, and nothing
while the picture is still being read. Made so, what was read off it is used as read,
and its number is still asked about.

**The twelfth (owner, 29 Dec 2026): purchase orders are kept beside the requests,
matched to them by the app, and every file is made small.**

* Requests has two tabs, Requests and PO. An order is a request with a mark on a page
  (`RequestPage.order`, `src/domain/requests/order.ts`), so no table was added: `requests`
  in the store never holds one, `orders` does, and whoever looks one up by its id or its
  bytes asks `together`. It goes by its own number at once and is asked nothing.
  One dropped among the requests that is headed as one is moved, and says so; `···` moves it
  either way.
* Which request it answers is worked out on the device each time (`orderMatch.ts`), never
  stored: the request's number or our quotation's on it, else the goods and who ordered.
  Only a clear winner is linked; two that could be it are shown to tap. What a person says
  is kept and stands. The request says "PO received".
* **Every file added is kept small and still readable**: a picture keeps its pixels and is
  pressed to about 150 kB (`pressed`), a scanned PDF has the pictures inside it made again
  (`files/small.worker.ts`) and is kept only if every word is still in it, any other file is
  packed. It is read from the clear one first. What cannot be made smaller safely (signed,
  locked, all lettering) is kept as it came.

**The thirteenth (owner, 29 Dec 2026): a purchase order is joined to its invoice and its
waybill, and the app says which jobs are still to be done.**

* A PO wants an invoice and a waybill until it has both (`src/domain/requests/orderWork.ts`),
  worked out from the papers each time and never stored: cancel the invoice and it is wanted
  again. A paper is a PO's when it was made from it (`quotationId` on an order holds its
  invoice, so no column was added), has its number among its terms, or came of the request
  or quotation it answers; never two orders' at once. Every paper of the chain shows the PO
  (`ChainCard`).
* **One PO is one job** (owner, 30 Dec 2026), by the first paper it wants, and one put in twice (a PDF and
  a photograph) is one: same number, and nothing that says it is another customer's (`asOne`). The assistant
  is given orders and requests in two lists, each counted by the app.
* The jobs are POs with no invoice, POs with goods still to go, and requests with no
  quotation: a card first on Home, a count on the menu, `/jobs` with a button that does each.
  A request that has been ordered is not asked to be quoted. In the app only; nothing is
  sent to the phone.
* "Make invoice" on a PO (`useBill.ts`) is a draft from the quotation, with its prices and its
  discount, or from what was ordered with none; the PO's number is on it. "It is already
  done" stops a PO asking. Nothing is asked for from a list that could not be read.

**The fourteenth (owner, 29 Dec 2026): nothing to pay, and nothing that expires.** v6's
DocFlow Pro (§U) is dropped: no subscription, plan, trial, price, badge or locked feature,
and no code that could ask for one (`src/sweeps/free.test.ts`). The tables it had are left
empty in the database. The Worker asks the database one question a day (`triggers`,
`wrangler.jsonc`), so a business that is away for a week is not put to sleep. **And nobody
waits for a receipt:** a payment is said to be saved the moment the account has it, its papers
follow, and one that was not saved says so and is never recorded twice when tried again.

**The fifteenth (owner, 29 Dec 2026): prices are found by the person, and there is no key.**
"Find prices" on each item of a request (`FindPrices.tsx`, `src/app/PricesFor.tsx`,
`src/domain/requests/prices.ts`) opens a shop's own search with the part typed in,
never the customer's name. The price brought back is typed, kept on the request's line with
its supplier, link, day and rate, and shown in the business's money, cheapest first. "Use
this" and a markup put it on the quotation, or on the draft there is. The day's rate comes
from a free service with no account (`src/data/rates.ts`) and can always be written over.
**No key, and nobody asked to sign up for one** (they refused it twice). Here the app never
reads a price off a page or says it did; the assistant does (sixteenth amendment).

**The sixteenth (owner, 29 Dec 2026): the assistant searches the web for prices itself, and only
for nothing.** `search_prices` (`src/app/assistant/searching.ts`, `src/data/webSearch.ts`) asks
Tavily straight from the browser with the part's name and number, never whose request it is: no
key, no account, no card, so nothing it could charge. **Nothing that costs money is ever used, or
offered.** It gives a few searches at a time; past that the chat says so and asks nobody else. A
price is read off the page by rule and never by the model (`webPrices.ts`): beside the very part
number, its mark read whole (`R$` is not dollars), and none where that is not sure. It is shown
with its page, and goes on a document only once the person has seen it and said which.
**Asking for a request or a purchase order puts its own pages on the screen** (`PagesCard.tsx`),
with the file to download, as asking for a document always did. **Any document asked
for is shown as its page, however it is asked** ("give me the invoice", "let me see the quote"),
and a summary, where one is asked for, comes under the page and never in its place
(`claims.ts`; owner, 29 Dec 2026). **One that is on this device is found and shown at once, and
no model is asked** (`src/app/assistant/showing.ts`): under half a second from Send
(`tools/browser/online.test.ts`). Where more was asked than to see it, it is up before the answer. A tool the model writes out in
its answer is done and never read by anybody (`worker/written.ts`).

**The seventeenth (owner, 30 Dec 2026): an invoice for a purchase order comes to what the order
comes to.** Its VAT, tax withheld, discount, delivery charge, number and address are put on by the
app, off the order's own words (`src/domain/requests/orderMoney.ts`, `orderAddress.ts`), in the chat
(`src/app/assistant/billing.ts`) and from "Make invoice" on the order (`orderBill.ts`). They are used
only where the invoice's own sum then comes to a total the order prints, to the kobo; where it does
not, nothing is put on and the card and the draft say what the order comes to. Where the order and
the quotation differ, the order is what is billed. An address on the order goes in the book for
somebody who has none, and on that invoice alone for somebody who has another. What a picture of an
order says of its prices is kept on its page (`RequestPage.money`), so no column was added. A PDF's words are put back where they stood on the
page first (`orderLayout.ts`): across for the sums, down for the address and who ordered. VAT, tax
withheld and discount have boxes on the card in the chat and in the editor's totals, typed as a
person types them (`src/ui/PercentField.tsx`).

**The eighteenth (owner, 30 Dec 2026): a table is a table, the latest is the latest, and chats are gone
back to.**

* **A spreadsheet is drawn as one** wherever its page is shown (`sheetRows.ts`, `SheetTable.tsx`), out of
  the words kept for it, so one added before is too: no empty columns, what is wanted and how many across
  a phone, "Show all columns" for the rest. Its small picture in Requests is that same table, headings and lines and all
  (`Thumb.tsx`), wide enough to be read, and never its words run together. Asked for in the chat, a request's items are put in a table by
  the app, no model asked (`wantsTable`, `claims.ts`; `showing.ts`); any other table the model writes, and
  only when asked (`Answer.tsx`).
* **"The latest" is the last put in** (`cameAt`, to the second), never the one being worked on. What was
  put in Requests while they talked of something else is told to the model in a `<note>`. "It" is what was
  shown or made last.
* **Recent chats**, a panel at the side: the last 30, on this device only (`src/data/chats.ts`,
  `docflow-chats`), gone at sign-out. One is gone back to with its cards, its thread and what was heard,
  and nothing more is sent than was before. A file itself is not kept with it, only its words. A document
  not saved is asked about before going to another, and comes back in the chat it was made in.

**The nineteenth (owner, 30 Dec 2026): nothing is kept twice, whichever way it comes in.**

* **A request or an order that is here already is not added again** (`src/features/requests/already.ts`): the
  same file, the same words, or the same number asking for the same things. In the chat it says "You already
  have this" and asks nothing; what is said next is about the one that is there. In Requests a second picture of
  it is put with the first by itself, and an exact copy of its words is not kept. One number with other things on
  it may be its next page: that is asked, and never decided. A different number, customer or kind of paper is
  another. Two that were in here before are asked about once.
* **A document just like one that is here** (`src/domain/documents/same.ts`: customer, day, lines and prices), a
  second quotation for a request, a second bill for an order: the one there is is shown, with "Make another
  anyway", in the chat and when one is issued by hand. Only a person can say two are wanted.
* **A customer typed in who is in the book** is that one (`src/app/addOnce.ts`), with what was blank filled in. The
  same name with another number is somebody else.

**The twentieth (owner, 31 Dec 2026): their quotation as they want it, and what is put right stays right.**

* **A note is on every quotation from the start** (`src/domain/documents/quotationNote.ts`): on Sikky's account their
  four lines, on anybody else's nothing until they write one. It is changed on one quotation, or for good in Settings or
  with "Use this on every quotation". Kept beside the numbering (`numberingPrefixes.quotationNote`), so no column was added.
  A thing said again takes the place of the line that said it (`terms.ts`). **Where the note speaks of VAT, VAT is said there
  and is not in the sum** on a quotation, asked for or not, unless they plainly say to put it in the total. Bills are as they were.
* **An item is what a trader would write, and then its part number**: "Li-ion battery charger 48V 350A, P/N 0419988" (`specification.ts`):
  the kind, the thing, the size or rating it is bought by. Not one bare word, and not what it measures, its colour or its weight
  where its number is known (`plainly.ts`). **The part number is the one after "P/N" or "PART NO."**, anywhere in the description
  (`partNumber.ts`); the code under "Item number" is as often the buyer's own store code, and is used only where nothing is called a
  part number. The assistant's lines are put right off the enquiry's own (`askedFor.ts`). Every word is on the request, one tap away.
* **What is put right in the chat is remembered** (`src/app/assistant/learning.ts`): a sentence that says how things are to be
  every time, by rule and never from the model, in their words, never an amount. It is said ("Noted for next time", with
  Undo), listed under My settings, kept in the Worker, the owner's for the whole business and anybody else's for them alone.
* **A contact is deleted from its own page, and from the bin beside it in the list** (owner, 2 Jan 2027; `RemoveCustomer.tsx`, `former.ts`): really gone where nothing was made for them, and otherwise out of
  every list while their documents stay as they are. No tool of the assistant's does it.
* **"Replaces QUO-…" is said in the app and never on the page.** An address prints on the lines it was written on, and who it
  is for is said once. **A PDF is called by the buyer's number** (`fileNameOf`: `RFQ-0042-Quotation.pdf`), and by ours where there is none.

**The twenty-first (owner, 1 Jan 2027): Home says how things stand, and is quiet when all is well.**

* **One plain sentence, or two, at the top** (`src/features/home/summary.ts`), most urgent first, out of the records and never a
  template over nothing. It never says "all clear" or "nothing urgent" while a list it goes by could not be read.
* **Two sums** (owed, with what is overdue; received this month, with today's), and under the search **a line for each thing that
  needs somebody, with how long the oldest has waited** (`Attention.tsx`). A count of nothing is no line; no lines is no strip; with
  nothing owed and nothing in there are no cards. A new account is asked for its first document. The purchase orders to bill
  (thirteenth amendment) are one of the lines, in place of the card of jobs there was.
* **Everything is worked out in one place** (`src/app/standing.ts`) and every figure goes to a list filtered by that same answer
  (`?show=`), so the two cannot disagree. Ages: a request from the day it came, an offer from the day it went out, goods from the day
  they were billed, a late bill from the day it was due.
* **"Hide amounts" beside the greeting, always there, covers every amount on Home** (`hidden.ts`; owner, 1 Jan 2027), in the sentence too, and is remembered on that device.
  Only Home: each card still opens its list.
* The page is drawn before anything is read, and the figures come as they are known.

**The twenty-second (owner, 1 Jan 2027): nothing ever vanishes silently.**

* **A draft, customer, saved item, request, expense or payment link that is deleted goes to the Bin** (Settings, 30 days; `repositories/bin.ts`),
  after one question, with Undo for a few seconds. Put back, it is exactly as it was, its number and what it was joined to included. A
  draft nobody put anything on is simply gone.
* **What was issued, and a payment, is never deleted, only cancelled**: its number is typed and a reason is given (`SayWhy`), which stays on
  it. Goods are to deliver and money is owed again because both are worked out, never by a total being changed. The button names it
  ("Cancel waybill", "Delete draft"), in More.
* **A customer with documents is never deleted**: they are archived, and brought back from the foot of Customers (eighth and twentieth amendments).
* **Owner and staff** (Settings → People; the first account is the owner). Staff make, send and delete drafts and their own unsent work;
  only an owner cancels, puts back, empties the Bin or says who is what. Staff are added by email and join with their own account.
* **Activity** (Settings) is every deletion, cancellation and restore, and no account can change or clear a line.
* **All of it is held to by the database** (`0045_nothing_vanishes.sql`, `supabase/tests/vanishes.test.ts`; triggers in `sqlite/schema.ts`),
  whatever a screen shows, and the assistant has no way to do any of it (`src/sweeps/assistantCannotDelete.test.ts`). Until the owner has
  run that file the app works as it did, the Bin says it is not set up yet, and "Delete this?" never promises one (`hasBin.ts`).

**The twenty-third (owner, 2 Jan 2027): the assistant answers any question about what is in the app.**

* **The app counts, adds up and ranks; the model never does** (`get_report`, `src/app/assistant/counting.ts`): most, least, how many,
  best customer, each month, what is spent on what, over requests, orders, every kind of document, payments and expenses, in one call.
  The same goods are one by their part number, and by kind too ("tires") for when nothing was asked for twice. Drafts and cancelled
  papers are left out, one put in twice is one, and two kinds of money are never one sum. Where the question plainly says what, it is
  counted before the model is asked (`reportFor`, `ahead.ts`).
* **It never ends with "too many steps".** The same thing is not looked up twice for one question, and on the last turn the Worker
  takes the tools away and it answers with what it has (`MOST_LOOKS`, `worker/rules.ts`), saying what it could not find out.

**Enter never sends** (owner, 29 Dec 2026): in the chat it is a new line, on every
keyboard, and only the send button sends.

**Download PDF is on every document, in every state** (owner, 28 Dec 2026), and on
every card in the chat whose document is kept. There is one way a PDF is made
(`pdfOf`, `src/app/page.ts`), so both give the very same file. **Nothing can be
downloaded from the chat that is not a saved record**: a card nobody saved has no
such button.

## The rules that are never traded away

1. **Simplicity first.** Nothing may be harder than the legacy app. Machinery
   (sync, outbox, UUIDs, RLS, tiers, locale) is invisible to users. No new
   required fields, ever.
2. **Do not lean on the network.** v6's "offline is the product" was dropped by
   the owner (fourth amendment). Still: making a PDF, sharing and totals happen
   on the device, and a lost connection never loses what somebody typed.
3. **Money is never inferred.** Amounts are integer minor units. Payments are
   ledger records; receipts are views of payments; balances are computed. No
   floats for money, anywhere.
4. **One word everywhere.** Type names, party labels and printed titles resolve
   ONLY through `src/domain/locale`. A hardcoded "Invoice"/"Waybill" string in
   UI/PDF/share code is a bug — the lint rule enforces this.
5. **Issued documents are immutable.** Reference, totals, labels and language
   freeze at issue. Corrections are void/credit/reissue. Sync must never
   rewrite them.
6. **Documents are never hostage.** A lapsed subscription never blocks viewing,
   sharing or exporting existing records. Export is free forever.

## Architecture invariants

* UI components import repositories from `src/data/repositories` — never a DB
  client, never Supabase, never SQLite directly.
* Every on-device mutation = record write + outbox enqueue in ONE SQLite
  transaction. A failed commit must not show "Saved".
* Server acknowledgement (not connectivity) completes an upload. All ops carry
  idempotency keys.
* Derived states (paid, overdue, expired) are computed at read time, never
  stored as truth.
* Files ~300 lines max as a maintainability target; don't split coherent logic
  to hit a number.
* Every screen ships with skeleton, empty state, toast feedback, dark-mode-safe
  tokens, a11y labels. No spinners, no blank screens.

## Workflow

* Phases run 0 → 7 per §Q. Do not start a phase before the prior gate passes.
  Current status lives in `PLAN.md`.
* Phase 0 first: repo reconciliation (legacy → `/legacy`, secrets scan +
  rotation BEFORE the move), hardware spikes with the pre-agreed kill criteria,
  money property tests into CI.
* Tests before merge: money property tests (fast-check) and lifecycle
  transition tests are blocking. Sync work additionally requires the chaos
  suite scenarios it touches.
* Never port `/legacy` data-layer code, Mail, or the Apps page. `/legacy` is
  read-only reference.
* When the spec and a simple user flow conflict: simplify, and note the
  deviation in the PR.

## Commands

```bash
npm run dev         # web dev server (memory repos)
npm run typecheck   # strict TS, zero errors policy
npm run lint        # includes docflow/no-hardcoded-type-name (Rule 4)
npm test            # money property tests + lifecycle tests (blocking)
npm run build       # must stay green on every commit
npm run verify      # all four, in the order CI runs them
npm run test:browser # the BUILT site in a real browser: records survive, engines run
npm run test:speed  # how long every screen, search, save and drop takes, a year of records in it,
                    # and the first visit, a camera photo and a PDF
npm run test:buttons # presses every control on every screen: no dead buttons
npm run test:live   # the site itself, once `main` is out: is the server's half answering?
npm run test:tail   # the suite, last 30 lines, EXIT CODE INTACT
```

### No dead buttons

**What does not work yet is not shown.** No "coming soon", no control that is
greyed out because the thing behind it does not exist, no button whose handler
is empty. A control may be switched off only while the person can still switch
it on (a form half filled in, a delivery not yet sent), and then it says how.
The one exception is the assistant where it cannot answer (fourth amendment).
`npm run test:buttons` presses everything; a new screen goes in its list.

### Nobody waits

**The record first, the work behind it.** A file dropped in is a request at
once (`src/app/intake`); keeping, drawing and reading it happen afterwards and
are written to the record as they finish. A save re-reads what it changed and
nothing else; pictures of enquiries are fetched when one is looked at. The
budgets are in `tools/browser/speed.test.ts`: 200 ms to open or save, 100 ms
to search. A new screen goes in its list.

**Home comes first.** Screens are fetched behind it (`src/app/later.tsx`), and
the copy kept for offline use behind those: a new screen is added with `later`,
never a plain import. A first visit is under 2 seconds on 4G
(`tools/browser/waits.test.ts`), measured over one line the workers
share, and **under 2 MB** for good, workers and all: what reads a picture, a PDF
or a barcode is fetched when one is used, never ahead.

**A new version reaches a tab nobody closes.** The kept copy takes over as soon
as it is whole, and an open page moves on to it by itself on Home or in the chat, with nothing
typed, open, being kept or being talked about (`src/app/MoveOn.tsx`,
`tools/browser/newer.test.ts`). It does not count on being told once: it looks for itself, and lets
in a version the browser has left waiting (`src/web/offline.ts`).

**And nothing is waited for for ever.** Whatever may never answer (a worker, a
picture, a server) goes through `src/web/inTime`, and when it is given up on the
person is told, the picture is kept, and they can try again or type it in.
Pictures are opened and packed in `src/web/draw`, never on the page: there
`toBlob` waits for an idle moment that a slow phone does not have.

### A slow line, and one that goes

**With an account the app opens on what was read last** (owner, 28 Dec 2026):
`src/data/near` keeps a copy of the records on the device (`docflow-last`), shows
it at once and reads behind it; when nobody answers it says how old it is. The
copy is gone at sign-out. **What only changes words is shown at once and sent
behind** (`queue.ts`): kept on the device until the server has it, tried again
further and further apart, sent once whatever happens to the answer, and a refusal
is said on every screen. **What is final or is money is never shown before the
server has said so**: issuing, a payment, a signature, a credit; and never over
an earlier change that was refused. The assistant's answer is read as it is
written (`worker/live.ts`), except one that may claim a document it has not made.

A screen uses the lists the store holds and never asks for its own: on Slow 3G
that is two seconds each. Budgets, in `tools/browser/slow.test.ts` (run it alone):
something on the screen in 3 s and under 500 kB before Home is usable, a screen or
a save in 1 s, back again in 2 s. `cut.test.ts` takes the line away mid-save.

### One part fails, one part is missing

**A table that cannot be read costs its own section and nothing else.** The store
reads each part on its own, with a time limit, and names what it could not read in
`missing`. A screen says what it stands on in its route (`Relies`, in
`src/app/Unavailable.tsx`); what depends on a missing part says "Not available"
in its place. **An unread list is empty because nobody knows, not because there is
nothing**: nothing is called settled, unpaid, unquoted or new from one, and no
payment is offered over it. `src/app/unavailable.test.tsx` breaks every part on
every screen and `tools/browser/missing.test.ts` every table the server is asked
for: a new screen goes in both lists.

### What went wrong is said as what it was

A crash on the server is not "check your connection" (owner, 29 Dec 2026):
`unreachable` is only for when nothing was reached. `askWorker` asks again twice
by itself before anybody is told. **A pretend server proves nothing about the real
one**: every suite answered for the Worker, and one that crashed on every question
passed them all. `tools/browser/answering.test.ts` runs the Worker's own code
(`worker/pretend.ts` is as strict as Cloudflare), and `npm run test:live` is run
after every release.

### Guards

**A fixture proves the rule detects a shape; only the mutation proves it
detects the bug.** Any new guard is unproven until the defect it was written
for has been reintroduced and the guard has gone red. Three versions of the
declared-field sweep passed their fixtures and still missed the real bug —
each failure was visible only by reverting the actual fix.

**A production guard must exclude test files.** A fixture writing a field
makes it read as filled while the column prints blank: `compose.test.ts`
assigned `unit: 'cartons'`, and that alone kept the sweep green over a
genuinely empty UNIT column. A test filling a shape proves the shape can be
filled, never that anything fills it.

**Know which shape a guard catches.** `tools/sweeps/declared.ts` catches
*declared and never consumed*. It does NOT catch *declared and never
reachably filled*: a field assigned by a mapper reads as written even when
nothing a user can reach ever fills it, so removing the step where a person
enters a value leaves the field looking filled. That second shape is what
produced `vehicleNumber` and `expectedDate`, and both were found by eye.
Answering it properly needs reachability analysis; a heuristic would produce
false positives, and a guard that cries wolf is one people learn to ignore.

**A text scan cannot tell a fill from an argument object.**
`format(strings.settings.perUnit, { unit: item.unit })` is the line that
PRINTS a unit, and it is the same shape as a line that fills one — so a read
counts as a write, from the very line proving it is a read. `SavedItem.unit`
survived on that alone. Two things now read as writes without being one: a
mapper assignment, and an argument object.

**Assert consumption, not declaration.** `expect(keys).toContain('unit')` was
true for as long as the column printed nothing. Assert the row, the rendered
value, the thing a person would see.

**Never pipe a test or build command through `tail`, `head`, or `grep.`** A
shell pipeline reports the status of its LAST command, and those always
succeed — so a suite with fifteen failures exits 0 and every check downstream
is told it passed. This is not hypothetical: it happened here, and a broken
suite was read as green and reported as green.

Use `npm run test:tail` (which does the trimming in-process, after the child
has exited, and re-raises the child's status), or capture the code before the
pipe: `npx vitest run > out.txt 2>&1; echo $?`. If a pipeline is genuinely
unavoidable, `set -o pipefail` first.

## Where things live

| Path | What |
| --- | --- |
| `DocFlow-Build-v6-Complete.md` | The authority (§A–§X) |
| `PLAN.md` | Phase status, gates, and the decisions taken so far |
| `src/domain/money` | Exact money: minor units, totals, distribution |
| `src/domain/documents` | Internal types, statuses, lifecycle and immutability |
| `src/pdf/letterhead` | Sikky's paper: the artwork, the letter, its type |
| `src/domain/payments` | The ledger: allocations, reversals, balances |
| `src/domain/locale` | Locale profiles and the §D terminology tables |
| `worker/` | The assistant and the reading of pictures, on Cloudflare |
| `tools/eslint` | The Rule-4 lint rule |
| `src/data/sqlite` | The records in this browser: SQLite in a worker |
| `tools/browser` | Suites that need a real browser (`BROWSER=1`) |
| `docs/spikes` | Phase-0 spike protocols with pre-agreed kill criteria |
| `docs/locale` | Native-speaker review sheet for the terminology drafts |
| `docs/discoverability` | §T keyword sheets and store listings |
| `legacy/` | The Base44 app. **Read-only reference. Never imported.** |

## Things Claude Code must not do

* Invent tax/banking rules — §J field sets are product samples pending market
  validation.
* Add cloud AI calls or silent online fallbacks — §N forbids them; the
  consented carve-out and the amendments above are the only exceptions, and each
  can be switched off.
* Bring back a subscription, a plan or a price (fourteenth amendment), or write to
  the `subscriptions`/`entitlements` tables from the client.
* Weaken RLS, log secrets, or commit keys. `.env` is gitignored; keys live in
  secure storage.
* Import anything from `legacy/` into `src/`. It is reference, not a library.
* Ship a terminology table that has not been signed off by a native speaker —
  `reviewStatus` gates it.
