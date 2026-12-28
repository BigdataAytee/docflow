# Every function, checked (28 December 2026)

Each was used the way a person uses it, on the finished site in a real browser,
and read back on every screen that shows it. **"With an account"** in these runs
is a stand-in for Supabase: nobody's real account was used, so sign-in, the
assistant's own answers and the reading of pictures by Cloudflare's model are
still to be seen once with a real account on the live address.

| Feature | Built | Working | In the app | Notes, and the check that proves it |
| --- | --- | --- | --- | --- |
| Invoices: create, issue, part payment, balance, chase, cancel, PDF, share | Yes | Yes | List, Home + | **Fixed:** a bill whose rest had moved to a newer one still offered "Record payment". An issued one is not edited: it is cancelled or credited (Rule 5). `sale`, `connected` |
| Quotations: create, issue, Edit quote, answer, "They've paid" | Yes | Yes | List | **Fixed:** "They've paid" flashed the wrong screen, and said nothing when it failed. The older version says "Replaced". `sale`, `landings` |
| Receipts: money owed, cash sale, part payment, signature | Yes | Yes | List, "They've paid" | **Fixed:** cash over the counter printed as "Cash on delivery". `sale`, `connected`, `landings` |
| Waybills: from an invoice, part delivery, outstanding, signing, "still to follow" | Yes | Yes | Invoice, Awaiting delivery | `deliveries`, `papers` |
| Adding items | Yes | Yes | Every document | **Fixed:** the saved items offered lay over Add, so a tap took the wrong item. `corrections` |
| Requests: picker, camera, paste, drag, share, numbering, dates, duplicates, statuses, Create quotation | Yes | Yes | Home, Requests | A picture's details now wait for a tap. `enquiry`, `details`, `stuck`, `requests.test` |
| Search inside pictures and PDFs | Yes | Yes | Requests, Home | On the device. `reading`, `enquiry` |
| Customers: create, edit, delete, balance, history, spreadsheet | Yes | Yes | Customers | **Fixed:** "Paid" left out what came in before the rest was billed again; history was in no order. One with documents cannot be deleted, and it says why. `sale`, `connected`, `customers` |
| Payments: record, allocate, undo, agreement with Home | Yes | Yes | Invoice | `connected`, `sale` |
| Home: outstanding, received, awaiting delivery, counts, search | Yes | Yes | Home | `sale`, `connected`, `deliveries` |
| Settings: details, logo, logo maker, payment methods, templates, lock | Yes | Yes | Settings | `connected`, `pictures`, `logo`, `lock` |
| The sixteen designs, Sikky included | Yes | Yes | Design step, Settings | **Fixed:** Prism cut through its title and hid its number. `papers`, `designs` |
| PDF of each document | Yes | Yes | Share PDF | Four of each type, in all sixteen designs. `papers` |
| Accounts: sign up, confirm, sign in, reset, refresh, restart | Yes | Stand-in only | Welcome | `signin`. Not yet with a real mailbox |
| Assistant | Yes | Stand-in only | Home, any request | `assistant`. The model's own answers are not measured yet |
| Pictures read by the vision model | Yes | Stand-in only | Requests | `details`. As above |
| One part fails, the rest works | Yes | Yes | Everywhere | Each table removed in turn. `missing`, `unavailable.test` |
| No dead buttons | Yes | Yes | Everywhere | Every control pressed. `buttons` |
| Speed | Yes | Yes | Everywhere | `speed`, `waits` |
