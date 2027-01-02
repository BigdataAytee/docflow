/**
 * Everything the assistant can do. What is not on this list it cannot do.
 *
 * Each one runs in the person's own browser, over the records already there
 * (`src/app/assistant`). Nothing here deletes, voids, issues, records a
 * payment or changes an issued document, and there must never be one that does:
 * asked to change an issued one, it offers a corrected copy as a new draft.
 * The ones that would write show a card instead: only a person's tap saves.
 */

export interface Schema {
  readonly type: 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean'
  readonly description?: string
  readonly properties?: Readonly<Record<string, Schema>>
  readonly required?: readonly string[]
  readonly additionalProperties?: false
  readonly items?: Schema
  readonly enum?: readonly string[]
}
export interface Tool {
  readonly name: string
  readonly description: string
  readonly input_schema: Schema
}

const text = (description: string): Schema => ({ type: 'string', description })
const list = (items: Schema, description: string): Schema => ({ type: 'array', items, description })
const one = (values: readonly string[], description: string): Schema => ({ type: 'string', enum: values, description })
const shape = (properties: Readonly<Record<string, Schema>>, required: readonly string[] = []): Schema => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
})

export const DOCUMENT_TYPES = ['quotation', 'invoice', 'receipt', 'waybill'] as const
export const TEMPLATES = [
  'classic', 'modern', 'minimal', 'bold', 'elegant', 'sidebar', 'executive', 'wave',
  'compact', 'sikky', 'aurora', 'ledger', 'botanic', 'prism', 'bloom', 'aria',
] as const
export const SCREENS = [
  'document', 'edit_draft', 'customer', 'request', 'requests', 'quotations', 'invoices', 'receipts',
  'waybills', 'customers', 'analytics', 'saved_items', 'business_details', 'payment_details', 'tax', 'deliveries', 'jobs',
] as const

const DRAFT = text('The id of a card you have shown (card_…) or of a document.')
const DAY = 'as YYYY-MM-DD'

const line = shape(
  {
    description: text('What it is, in the source’s own words, with the kind and the size or rating it is bought by, such as "Solid tire 150/60-8" or "Battery charger 48V": no other dimensions, no colour. The whole wording only when the person asks for it in full. Leave the part number out of this.'),
    part_number: text('The number after P/N or PART NO. in the source, exactly as written. The buyer’s item code only when there is no such number.'),
    quantity: { type: 'number', description: 'Leave out when the source does not say.' },
    unit: text('Such as pcs, bags, m. Only when the source says. It is not printed, so when it is a measure (metres, kg, litres) end the description with it too: "Flexible cable 4x1.5mm, metres".'),
    unit_price: text(
      'Plain digits in the document’s currency, such as 45000.00. ONLY a price the person said or that is in a file or request. It is checked against those, and left blank if it is in none of them. Never work one out, and never put the markup in it.',
    ),
    price_from_document: text('To use a price quoted before: document_id from find_past_prices.'),
    price_from_line: text('And line_id from the same row.'),
  },
  ['description'],
)

const LINE: Schema = { type: 'integer', description: 'Which line, counted from 1 as it is numbered on the document now (S/N).' }
/** A line that is there already: what is left out of a change stays as it is. */
const lineChange = shape(
  {
    line: LINE,
    description: text('What to call it instead.'),
    part_number: text('With description, when it has one: both are written again.'),
    quantity: { type: 'number', description: 'How many it is to be, not how many more.' },
    unit: text('Such as pcs. Empty takes it off.'),
    unit_price: text('The new price, one the person said, in plain digits such as 45000.00. Empty leaves it blank.'),
    price_percent: { type: 'number', description: 'Or this much on its price as it stands: 10 puts it up by 10%, -5 takes 5% off. Only one the person asked for.' },
    price_from_document: text('Or a price quoted before: document_id from find_past_prices.'),
    price_from_line: text('And line_id from the same row.'),
    move_to: { type: 'integer', description: 'The place it is to have in the list.' },
  },
  ['line'],
)
export const TAKEN_OFF = [
  'buyer_reference', 'delivery_place', 'delivery_time', 'availability', 'vat_note', 'all_terms', 'valid_until', 'due_date',
  'customer', 'addressed_to', 'driver', 'vehicle', 'dispatch_date', 'expected_date',
] as const

const FULL: Schema = { type: 'boolean', description: 'True ONLY when the person asked for the full wording of the items. Otherwise leave it out: the app cuts a long specification to a short name.' }

const taxes = {
  vat_percent: { type: 'number', description: 'VAT added, 7.5 for 7.5%. Only one the person asked for or the source states. 0 takes it off. An order’s own is put on by the app.' } satisfies Schema,
  withholding_percent: { type: 'number', description: 'Withholding tax taken off an invoice, the same way.' } satisfies Schema,
}

const terms = {
  buyer_reference: text('The buyer’s own reference for their enquiry.'),
  delivery_place: text('Where the goods are to go.'),
  delivery_time: text('Such as "3 weeks".'),
  availability: text('Such as "Ex stock".'),
  vat_note: text('How VAT stands, in words, such as "Prices exclude VAT".'),
  other_terms: list(text('One short line.'), 'Anything else to print under the totals.'),
  valid_days: { type: 'integer', description: 'How many days from today it stands for.' } satisfies Schema,
  customer_address: text('The customer’s address, as the person gave it.'),
  due_date: text(`When an invoice is to be paid, ${DAY}.`),
}

/** The same again, without saying it all again: every word here is paid for with every question. */
const bare = (properties: Readonly<Record<string, Schema>>): Readonly<Record<string, Schema>> =>
  Object.fromEntries(Object.entries(properties).map(([name, { description: _said, ...rest }]) => [name, rest]))

export const TOOLS: readonly Tool[] = [
  // Reading.
  {
    name: 'search_records',
    description:
      'Search the business’s own documents, requests (enquiries, and the purchase orders customers sent, with every word read off their pages), customers and saved items, line items and part numbers included. Use it for "show me everything for…" and "find the one with…". Dates and types narrow it. Newest first, so the latest of a kind is the first row.',
    input_schema: shape({
      query: text('A name, number, part number, reference or words. Leave out to list by date or type alone.'),
      kinds: list(one(['document', 'request', 'purchase_order', 'customer', 'item'], 'Kind of record.'), 'Only these kinds. A PO, LPO or order from a customer is purchase_order.'),
      document_type: one(DOCUMENT_TYPES, 'Only this type of document.'),
      from: text(`From this day, ${DAY}.`),
      to: text(`Up to this day, ${DAY}.`),
    }),
  },
  {
    name: 'read_document',
    description: 'One document in full: who it is for, its lines and prices, terms, totals, status and what is still owed on it. Also opens a card you have shown, and the words of a file.',
    input_schema: shape({ document_id: text('Its id; or card_… or f1.') }, ['document_id']),
  },
  {
    name: 'read_request',
    description: 'One request or purchase order in full: who asked, their reference, where it goes, the lines, every word on its pages, and its quotation if it has one.',
    input_schema: shape({ request_id: text('Its id.') }, ['request_id']),
  },
  {
    name: 'get_customer',
    description: 'One customer: their details, their documents, what they have been billed, have paid and still owe.',
    input_schema: shape({ customer_id: text('Their id, from search_records.') }, ['customer_id']),
  },
  {
    name: 'get_money',
    description: 'What is outstanding and overdue, in total and by customer, and what was received, spent and kept between two days (this month when no days are given). Use it for "who owes me money?" and "how much did I make?".',
    input_schema: shape({ from: text(`${DAY}.`), to: text(`${DAY}.`) }),
  },
  {
    name: 'get_report',
    description:
      'Counts, adds up and ranks the records, all of them in one call. Use it for every question of most, least, best, top, how many, how much, how often, average, biggest, which customers, which goods, which month, and who has stopped. "Most requested goods" is of requests by item; "best sellers" is of invoices by item; "my best customers" is of invoices by customer; "who has not bought lately" is the same with order oldest; "sales each month" is of invoices by month; "what do I spend most on" is of expenses by kind; "the biggest invoice" is of invoices by each.',
    input_schema: shape(
      {
        of: one(['requests', 'purchase_orders', 'quotations', 'invoices', 'receipts', 'waybills', 'payments', 'expenses'], 'requests is what customers asked a price for, purchase_orders what they ordered, invoices what was sold. Drafts and cancelled ones are not counted.'),
        by: one(['item', 'customer', 'month', 'kind', 'each'], 'kind is the status, how it was paid, or the category of an expense. each is one row for every record.'),
        rank: one(['times', 'quantity', 'value'], 'Leave out for the usual: times for what was asked, value for what was sold.'),
        order: one(['most', 'least', 'newest', 'oldest'], 'most when left out.'),
        customer: text('Only this customer, by name or id.'),
        item: text('Only goods with these words or this part number, such as "forklift tire".'),
        from: text(`${DAY}.`),
        to: text(`${DAY}.`),
      },
      ['of', 'by'],
    ),
  },
  {
    name: 'get_deliveries',
    description:
      'Orders with goods still owed, oldest first: what was ordered, what the waybills say has gone out, what has still to go, and the note on why. Use it for "what haven’t I delivered?" and "what is still owed to…?". Goods, not money. To make the waybill for what is left, give them show_screen deliveries: one tap there does it.',
    input_schema: shape({ customer_id: text('Only this customer’s, delivered in full or not. Leave out for everybody’s still owed.') }),
  },
  {
    name: 'get_jobs',
    description: 'What is still to be done, in two lists that are never added together or mixed up: purchase orders (a customer has ordered) with no invoice or waybill yet, and requests (a customer only asked for a price) not quoted. Say how_many as it is given, one purchase order being one however many papers it wants. Asked about orders, answer with the purchase orders. Use it for "what have I to do?" and "which orders are not done?". show_screen jobs has a button that does each.',
    input_schema: shape({}),
  },
  {
    name: 'list_saved_items',
    description: 'The saved items, with the last price each was sold at.',
    input_schema: shape({ query: text('Only those matching this.') }),
  },
  {
    name: 'find_past_prices',
    description:
      'What parts were quoted or billed at before, newest first: price, customer, date, document_id and line_id. Ask for every part of an enquiry in one call, before quoting it.',
    input_schema: shape(
      {
        parts: list(
          shape({ part_number: text('When it has one.'), description: text('Otherwise, or as well.') }),
          'The parts to look up.',
        ),
      },
      ['parts'],
    ),
  },
  {
    name: 'search_prices',
    description:
      'Search the web for what parts sell for now, and put the list on the person’s screen: shop, price, what that is in the business’s own money, and a link to each page. Use it whenever they ask to search, check or find a price online. Read the request or order first for the part numbers. Up to 3 parts.',
    input_schema: shape({ parts: list(shape({ part_number: text('Exactly as written.'), description: text('What it is and what it is for, such as "Nissan forklift transmission control valve". Never who asked for it.') }, ['part_number']), 'The parts.') }, ['parts']),
  },
  // Creating. Every one shows a card, and saves nothing until it is confirmed.
  {
    name: 'create_document',
    description:
      'Show the person a new draft quotation, invoice, receipt or waybill, as it will look and with its totals worked out by the app. It is NOT saved until they press Create it, and then as a draft. For one enquiry, one call; for five, five. It needs only what the person said: nothing has to be in the records first.',
    input_schema: shape(
      {
        type: one(DOCUMENT_TYPES, 'waybill is the delivery document, whatever the business calls it.'),
        customer_id: text('Only an id you were given in a result. Otherwise use new_customer: they need not be in the book.'),
        new_customer: shape(
          { name: text('As written in the source, or as the person said it.'), phone: text('If given.'), email: text('If given.'), address: text('If given.') },
          ['name'],
        ),
        lines: list(line, 'In the order of the source, none left out.'),
        full_wording: FULL,
        markup_percent: { type: 'number', description: 'Added by the app to every price on it. Only one the person asked for.' },
        discount_percent: { type: 'number', description: 'Off the whole document. Only one the person asked for.' },
        ...taxes,
        template: one(TEMPLATES, 'The design, which people also call a preset or a template. "CK" is sikky. Leave out for the usual one.'),
        ...terms,
        file_ids: list(text('Such as f1.'), 'The files this answers. They are kept as a request linked to it, both ways.'),
        request_id: text('Or the request already saved that this answers. For an invoice, the purchase order it bills: always give it.'),
        replaces_card: text('The card this one takes the place of, when they asked for a change.'),
      },
      ['type', 'lines'],
    ),
  },
  {
    name: 'create_request',
    description: 'Offer to add a customer’s enquiry to Requests: files, or words the person wrote or pasted here. Saved only when they press the button.',
    input_schema: shape({
      file_ids: list(text('Such as f1.'), 'Pages of the same enquiry together. One call for each enquiry.'),
      words: text('Or what the customer asked for, copied exactly from what the person wrote.'),
    }),
  },
  {
    name: 'add_customer',
    description: 'Save a contact: somebody new goes in the customers at once, and somebody there already has these details added. They can edit or undo it on the card. Not needed before create_document, which can take a new customer.',
    input_schema: shape(
      {
        name: text('As written.'),
        kind: one(['company', 'person'], 'What they are.'),
        phone: text('If given.'),
        email: text('If given.'),
        address: text('If given.'),
        contact_person: text('Who to ask for there, if given.'),
        role: text('What that person does there, if given.'),
        customer_id: text('When it is for somebody in the book already.'),
        is_new: { type: 'boolean', description: 'Only when the person said it is somebody else than the one of nearly the same name.' },
      },
      ['name'],
    ),
  },
  {
    name: 'change_document',
    description:
      'Change anything on any quotation, invoice, receipt or waybill: a card you have shown, a saved draft, or one already issued. Its lines, prices, quantities, customer, address, dates, terms, driver, vehicle, discount or design. Give only what is to change, all of it in one call; the rest stays as it is. Shows the changed card, saved only when they confirm. One already issued is never altered: the card is then a corrected copy, a new draft to take its place, and the answer says what to tell the person.',
    input_schema: shape(
      {
        document_id: text('Its id, its number such as INV-0012, or the card_… you have shown.'),
        change_lines: list(lineChange, 'Lines that are there already.'),
        remove_lines: list(LINE, 'Lines to take off.'),
        add_lines: list(shape(bare(line.properties ?? {}), line.required), 'New lines, put at the end, each as in create_document.'),
        full_wording: FULL,
        customer_id: text('Somebody else it is for, by an id you were given.'),
        new_customer: shape(
          { name: text('As the person said it.'), phone: text('If given.'), email: text('If given.'), address: text('If given.') },
          ['name'],
        ),
        addressed_to: text('Who and where it is addressed to on this one only, a line each, as the person said it.'),
        issue_date: text(`The date on it, ${DAY}.`),
        valid_until: text(`The day it stands until, ${DAY}.`),
        // As in create_document.
        ...bare(terms),
        due_date: terms.due_date,
        driver: text('On a waybill.'),
        vehicle: text('On a waybill, the number of the vehicle.'),
        dispatch_date: text(`On a waybill, the day it leaves, ${DAY}.`),
        expected_date: text(`On a waybill, the day it should arrive, ${DAY}.`),
        markup_percent: { type: 'number', description: 'On every price. Only one the person asked for.' },
        discount_percent: { type: 'number', description: 'Off the whole. Only one the person asked for. 0 takes it off.' },
        ...bare(taxes),
        template: one(TEMPLATES, 'The design.'),
        take_off: list(one(TAKEN_OFF, 'What.'), 'Things to take off it altogether.'),
        take_off_terms: list(text('Words of the line.'), 'Other lines of its terms to take off.'),
      },
      ['document_id'],
    ),
  },
  {
    name: 'add_line_items',
    description: 'Add lines to a card or a saved draft. Shows the changed card; saved only when they confirm.',
    input_schema: shape({ draft_id: DRAFT, lines: list(line, 'The lines to add.'), full_wording: FULL }, ['draft_id', 'lines']),
  },
  {
    name: 'apply_markup_or_discount',
    description:
      'Put a markup on every price, or a discount off the whole, on a card or a saved draft. On a card the markup takes the place of the one before it; on a saved draft it goes on the prices as they stand. Shows the changed card.',
    input_schema: shape(
      {
        draft_id: DRAFT,
        markup_percent: { type: 'number', description: 'Only one the person asked for.' },
        discount_percent: { type: 'number', description: 'Only one the person asked for. 0 takes it off.' },
      },
      ['draft_id'],
    ),
  },
  {
    name: 'set_terms',
    description: 'Set validity, delivery time, availability, the VAT note or other terms on a card or a saved draft. What is left out stays as it is. Shows the changed card.',
    input_schema: shape({ draft_id: DRAFT, ...terms, template: one(TEMPLATES, 'The design.') }, ['draft_id']),
  },
  // Acting.
  {
    name: 'make_pdf',
    description: 'Put a saved document, or the request or purchase order a customer sent, on the person’s screen: the page itself, with buttons to open it and to save or share its PDF. Use it whenever they ask to show, display, see, open, print or share one.',
    input_schema: shape({ document_id: text('Its document_id, or the request_id of a request or purchase order.') }, ['document_id']),
  },
  {
    name: 'link_to_request',
    description: 'Offer to attach a saved quotation to a request, which marks the request quoted. Saved only when they confirm.',
    input_schema: shape({ document_id: text('The quotation.'), request_id: text('The request.') }, ['document_id', 'request_id']),
  },
  {
    name: 'draft_reply_email',
    description: 'Write the email a document goes with. The person sees it, changes it and sends it themselves. Nothing is sent by this.',
    input_schema: shape(
      { document_id: text('The document it carries.'), subject: text('Short.'), body: text('Plain text, in the business’s voice, signed with its name.') },
      ['document_id', 'subject', 'body'],
    ),
  },
  {
    name: 'show_screen',
    description:
      'Give the person a button to the right screen. Use it for whatever you cannot do: deleting, voiding, issuing, recording a payment.',
    input_schema: shape({ screen: one(SCREENS, 'Which.'), id: text('Of the document, customer or request, for those screens.') }, ['screen']),
  },
]

/** What change_document does as well. They still work for whoever asks for them, and are not told of. */
const COVERED = new Set(['add_line_items', 'apply_markup_or_discount', 'set_terms'])
export const OFFERED: readonly Tool[] = TOOLS.filter(({ name }) => !COVERED.has(name))
