/**
 * Database rows ↔ the repository contracts (§C, §E).
 *
 * Every repository implementation over Supabase is two things: a query, and a
 * translation. The queries are thin; the translation is where the bugs live,
 * and all of them are quiet:
 *
 *  · **snake_case both ways.** A column read under the wrong name is
 *    `undefined`, not an error, so a mistyped mapping shows up as a missing
 *    customer rather than a crash.
 *  · **Optional is not null.** The app is built with
 *    `exactOptionalPropertyTypes`, so `{ phone: undefined }` and `{}` are
 *    different types — and Postgres only has the first. `omitNull` is how the
 *    two meet, and using it is not a style choice: a customer with
 *    `phone: undefined` on the record prints a blank line on a PDF (§I).
 *  · **Money is minor units, on both sides.** `bigint` columns come back from
 *    `pg` as strings and from PostgREST as numbers, so every amount goes
 *    through `Number(...)` on the way in and never through a float on the way
 *    out (Rule #3).
 *  · **`null` sometimes MEANS something.** `default_signature_asset_id` null
 *    is "the owner removed it", which a patch must be able to express (§M).
 *    Absent and null are kept apart there on purpose.
 *
 * These are pure functions with no client, so they are unit-tested here AND
 * round-tripped through a real Postgres in `supabase/tests/rows.test.ts` —
 * which is what proves the column names exist, rather than assuming.
 */

import type { SavedPaymentLink } from '../../domain/payments/links'
import type {
  AssetRecord,
  Company,
  CreditNoteRecord,
  Customer,
  CustomerPatch,
  DocumentRecord,
  Expense,
  LinkTokenRecord,
  RecurrenceRecord,
  Payment,
  PaymentAllocation,
  SavedItem,
  ShareEvent,
  RequestRecord,
  RequestLine,
  RequestPage,
} from '../repositories'
import type { DocumentType, FrozenLabels, LineItem } from '../../domain/documents/types'
import { money } from '../../domain/money/money'
import { toIsoDay } from '../../domain/dates/calendar'

/** A row as the driver hands it over. Deliberately loose: this is the seam. */
export type Row = Record<string, unknown>

/**
 * Drops keys whose value is null or undefined.
 *
 * The one function that makes `exactOptionalPropertyTypes` and SQL agree:
 * Postgres says "no value" with null, the domain says it by having no key,
 * and a record carrying `phone: undefined` is not the same as one without a
 * phone — it prints a blank line (§I) and fails an equality check.
 */
export type Present<T> = { [K in keyof T]?: Exclude<T[K], null | undefined> }

export function omitNull<T extends Record<string, unknown>>(source: T): Present<T> {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(source)) {
    if (value !== null && value !== undefined) out[key] = value
  }
  // `Present<T>` rather than `Partial<T>`: under `exactOptionalPropertyTypes`
  // a `Partial` still admits an explicit `undefined`, which is the very thing
  // this function exists to remove. The type has to say what it did.
  return out as Present<T>
}

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined

/** `bigint` arrives as a string from `pg` and a number from PostgREST. */
const minor = (value: unknown): number => {
  const n = typeof value === 'string' ? Number(value) : typeof value === 'number' ? value : 0
  return Number.isFinite(n) ? n : 0
}

/** An amount that may not be there. Nothing is not nought: "balance 0" says it is paid. */
const maybeMinor = (value: unknown): number | undefined => (value === null || value === undefined ? undefined : minor(value))

const bool = (value: unknown): boolean | undefined =>
  typeof value === 'boolean' ? value : undefined

/**
 * A `date` column comes back as a Date from `pg` and a string from PostgREST.
 *
 * `pg` parses a bare `DATE` to LOCAL midnight, so `toISOString()` shifted it
 * backwards a day everywhere west of Greenwich — an invoice stored as the
 * 14th read back as the 13th. The local getters return the day that was
 * stored, which is the only answer a `date` column has.
 */
const day = (value: unknown): string | undefined => {
  if (value instanceof Date) {
    return toIsoDay(value.getFullYear(), value.getMonth() + 1, value.getDate())
  }
  return text(value)
}

const stamp = (value: unknown): string | undefined => {
  if (value instanceof Date) return value.toISOString()
  return text(value)
}

const json = <T,>(value: unknown, fallback: T): T => {
  if (value === null || value === undefined) return fallback
  if (typeof value === 'string') {
    try {
      return JSON.parse(value) as T
    } catch {
      return fallback
    }
  }
  return value as T
}

// ---------------------------------------------------------------- companies

export function toCompany(row: Row): Company {
  const tax = json<{ taxRatePpm?: number; whtRatePpm?: number }>(row['tax_defaults'], {})
  return {
    id: String(row['id']),
    name: String(row['name'] ?? ''),
    localeRegion: String(row['locale_region'] ?? 'NG'),
    localeLanguage: String(row['locale_language'] ?? 'en'),
    currency: String(row['currency'] ?? 'NGN'),
    numberingPrefixes: json(row['numbering_prefixes'], {}),
    bankFields: json(row['bank_fields'], {}),
    enabledPaymentMethods: json<string[]>(row['enabled_payment_methods'], []),
    ...(row['payment_links'] === null || row['payment_links'] === undefined
      ? {}
      : { paymentLinks: json<SavedPaymentLink[]>(row['payment_links'], []) }),
    ...omitNull({
      address: text(row['address']),
      phone: text(row['phone']),
      email: text(row['email']),
      website: text(row['website']),
      documentNote: text(row['document_note']),
      // Marked in the database and nowhere else: never by the name somebody typed (0044).
      letterhead: text(row['letterhead']),
      brandColour: text(row['brand_colour']),
      nameStyle: text(row['name_style']) as Company['nameStyle'],
      logoSize: text(row['logo_size']) as Company['logoSize'],
      logoAssetId: text(row['logo_asset_id']),
      taxRatePpm: tax.taxRatePpm,
      whtRatePpm: tax.whtRatePpm,
      signatureRequired: bool(row['signature_required']),
    }),
    // NOT through omitNull: null here means "the owner removed it", which a
    // patch has to be able to say (§M).
    ...(row['default_signature_asset_id'] === undefined
      ? {}
      : { defaultSignatureAssetId: (row['default_signature_asset_id'] as string | null) ?? null }),
  }
}

export function fromCompany(patch: Partial<Company>): Row {
  const row: Row = {
    ...omitNull({
      name: patch.name,
      locale_region: patch.localeRegion,
      locale_language: patch.localeLanguage,
      currency: patch.currency,
      numbering_prefixes: patch.numberingPrefixes,
      bank_fields: patch.bankFields,
      enabled_payment_methods: patch.enabledPaymentMethods,
      ...('paymentLinks' in patch ? { payment_links: patch.paymentLinks ?? null } : {}),
      address: patch.address,
      phone: patch.phone,
      email: patch.email,
      website: patch.website,
      document_note: patch.documentNote,
      brand_colour: patch.brandColour,
      name_style: patch.nameStyle,
      logo_size: patch.logoSize,
      logo_asset_id: patch.logoAssetId,
      signature_required: patch.signatureRequired,
    }),
  }
  // The rates live together in one jsonb column (§E `tax_defaults`), as parts
  // per million so 7.5% is an integer (§K).
  if (patch.taxRatePpm !== undefined || patch.whtRatePpm !== undefined) {
    row['tax_defaults'] = omitNull({
      taxRatePpm: patch.taxRatePpm,
      whtRatePpm: patch.whtRatePpm,
    })
  }
  // An explicit null clears it; an absent key leaves it alone.
  if (patch.defaultSignatureAssetId !== undefined) {
    row['default_signature_asset_id'] = patch.defaultSignatureAssetId
  }
  return row
}

// ---------------------------------------------------------------- customers

export function toCustomer(row: Row): Customer {
  return {
    id: String(row['id']),
    companyId: String(row['company_id']),
    kind: (text(row['kind']) as Customer['kind']) ?? 'person',
    name: String(row['name'] ?? ''),
    labels: json<string[]>(row['labels'], []),
    ...omitNull({
      phone: text(row['phone']),
      email: text(row['email']),
      address: text(row['address']),
      privateNote: text(row['private_note']),
    }),
  }
}

export function fromCustomer(patch: Partial<Customer>): Row {
  return omitNull({
    company_id: patch.companyId,
    kind: patch.kind,
    name: patch.name,
    phone: patch.phone,
    email: patch.email,
    address: patch.address,
    labels: patch.labels,
    private_note: patch.privateNote,
  })
}

/** An edit: a field present without a value is cleared, not skipped. */
export function fromCustomerPatch(patch: CustomerPatch): Row {
  const row = fromCustomer(patch as Partial<Customer>)
  const columns = { phone: 'phone', email: 'email', address: 'address', privateNote: 'private_note' } as const
  for (const [field, column] of Object.entries(columns)) {
    if (field in patch && patch[field as keyof typeof columns] === undefined) row[column] = null
  }
  return row
}

// ---------------------------------------------------------------- documents

export function toDocument(row: Row): DocumentRecord {
  return {
    id: String(row['id']),
    companyId: String(row['company_id']),
    type: String(row['type']) as DocumentType,
    status: String(row['status'] ?? 'draft'),
    currency: String(row['currency'] ?? 'NGN'),
    lineItems: json<LineItem[]>(row['line_items'], []),
    totalMinor: minor(row['total_minor']),
    // Both stay NULL rather than absent: §M freezes them at issue, and a
    // draft's null is the thing that says it has not been issued.
    issuedReference: (text(row['issued_reference']) ?? null) as string | null,
    ...(text(row['reference_override']) === undefined
      ? {}
      : { referenceOverride: text(row['reference_override']) as string }),
    ...(text(row['terms']) === undefined ? {} : { terms: text(row['terms']) }),
    ...(row['payment_links'] === null || row['payment_links'] === undefined
      ? {}
      : { paymentLinks: json<SavedPaymentLink[]>(row['payment_links'], []) }),
    /* A balance invoice's deductions — absent on every ordinary invoice. */
    ...(row['deductions'] === null || row['deductions'] === undefined
      ? {}
      : {
          deductions: json<{ paidAt: string; amountMinor: number }[]>(row['deductions'], []),
        }),
    ...(row['tax_rate_ppm'] === null || row['tax_rate_ppm'] === undefined
      ? {}
      : { taxRatePpm: Number(row['tax_rate_ppm']) }),
    ...(row['wht_rate_ppm'] === null || row['wht_rate_ppm'] === undefined
      ? {}
      : { whtRatePpm: Number(row['wht_rate_ppm']) }),
    frozenLabels: (json<FrozenLabels | null>(row['frozen_labels'], null) ?? null),
    ...omitNull({
      customerId: text(row['customer_id']),
      issueDate: day(row['issue_date']),
      dueDate: day(row['due_date']),
      validUntil: day(row['valid_until']),
      convertedFromId: text(row['converted_from_id']),
      paymentId: text(row['payment_id']),
      linkedInvoiceId: text(row['related_invoice_id']),
      supersedesId: text(row['supersedes_id']),
      signatureAssetId: text(row['signature_asset_id']),
      deliveryAddress: text(row['delivery_address']),
      driverName: text(row['driver_name']),
      vehicleNumber: text(row['vehicle_number']),
      dispatchDate: day(row['dispatch_date']),
      expectedDate: day(row['expected_delivery_date']),
      recurrenceKey: text(row['recurrence_key']),
      templateId: text(row['template_id']),
      showLogo: bool(row['show_logo']),
      brandColour: text(row['brand_colour']),
      discountRatePpm: maybeMinor(row['discount_rate_ppm']),
      signerName: text(row['signer_name']),
      signerRole: text(row['signer_role']),
      signerSignatureAssetId: text(row['signer_signature_asset_id']),
      billsBalanceOfId: text(row['bills_balance_of_id']),
      billedTotalMinor: maybeMinor(row['billed_total_minor']),
      balanceAfterMinor: maybeMinor(row['balance_after_minor']),
      invoiceTotalMinor: maybeMinor(row['invoice_total_minor']),
      paidBeforeMinor: maybeMinor(row['paid_before_minor']),
      signedAt: stamp(row['signed_at']),
      deliveryPhotoAssetId: text(row['delivery_photo_asset_id']),
      cancelReason: row['cancel_reason'] == null ? undefined : String(row['cancel_reason']),
      cancelledAt: row['cancelled_at'] == null ? undefined : String(row['cancelled_at']),
      stillToFollow: json<DocumentRecord['stillToFollow']>(row['still_to_follow'], undefined),
      nothingToDeliver: bool(row['nothing_to_deliver']),
      deliveryNotes: json<DocumentRecord['deliveryNotes']>(row['delivery_notes'], undefined),
    }),
  }
}

const CLEARED = [
  ['customerId', 'customer_id'], ['issueDate', 'issue_date'], ['dueDate', 'due_date'], ['validUntil', 'valid_until'], ['deliveryAddress', 'delivery_address'],
  ['driverName', 'driver_name'], ['vehicleNumber', 'vehicle_number'], ['dispatchDate', 'dispatch_date'], ['expectedDate', 'expected_delivery_date'],
] as const

export function fromDocument(patch: Partial<DocumentRecord>): Row {
  const row: Row = omitNull({
    company_id: patch.companyId,
    type: patch.type,
    status: patch.status,
    currency: patch.currency,
    line_items: patch.lineItems,
    total_minor: patch.totalMinor,
    customer_id: patch.customerId,
    issue_date: patch.issueDate,
    due_date: patch.dueDate,
    valid_until: patch.validUntil,
    converted_from_id: patch.convertedFromId,
    payment_id: patch.paymentId,
    related_invoice_id: patch.linkedInvoiceId,
    supersedes_id: patch.supersedesId,
    signature_asset_id: patch.signatureAssetId,
    delivery_address: patch.deliveryAddress,
    driver_name: patch.driverName,
    vehicle_number: patch.vehicleNumber,
    dispatch_date: patch.dispatchDate,
    expected_delivery_date: patch.expectedDate,
    recurrence_key: patch.recurrenceKey,
    signer_name: patch.signerName,
    signer_role: patch.signerRole,
    signer_signature_asset_id: patch.signerSignatureAssetId,
    bills_balance_of_id: patch.billsBalanceOfId,
    billed_total_minor: patch.billedTotalMinor,
    balance_after_minor: patch.balanceAfterMinor,
    invoice_total_minor: patch.invoiceTotalMinor,
    paid_before_minor: patch.paidBeforeMinor,
    signed_at: patch.signedAt,
    delivery_photo_asset_id: patch.deliveryPhotoAssetId,
    still_to_follow: patch.stillToFollow,
    delivery_notes: patch.deliveryNotes,
    nothing_to_deliver: patch.nothingToDeliver,
  })
  // These two are nullable on purpose: a draft HAS no reference, and writing
  // null is how it is created (§M).
  if (patch.issuedReference !== undefined) row['issued_reference'] = patch.issuedReference
  /*
   * `in`, not `!== undefined`: a CLEARED number has to travel. Asking whether
   * the value is undefined cannot tell "the owner emptied this field" from
   * "this patch does not mention it", so clearing never reached the server
   * and the next device down the sync still had the old number.
   */
  if ('referenceOverride' in patch) row['reference_override'] = patch.referenceOverride ?? null
  if ('templateId' in patch) row['template_id'] = patch.templateId ?? null
  if ('showLogo' in patch) row['show_logo'] = patch.showLogo ?? null
  if ('brandColour' in patch) row['brand_colour'] = patch.brandColour ?? null
  // Taken off a draft again. Named with nothing in it, so it has to travel.
  for (const [field, column] of CLEARED) if (field in patch && patch[field] === undefined) row[column] = null
  if ('discountRatePpm' in patch) row['discount_rate_ppm'] = patch.discountRatePpm ?? null
  if ('terms' in patch) row['terms'] = patch.terms ?? null
  if ('paymentLinks' in patch) row['payment_links'] = patch.paymentLinks ?? null
  /*
   * `'deductions' in patch`, not `!== undefined`, for the same reason the two
   * lines above use it: a conditional spread cannot tell "clear this" from
   * "this patch does not mention it", so clearing would never reach the
   * server.
   */
  if ('deductions' in patch) row['deductions'] = patch.deductions ?? null
  if (patch.taxRatePpm !== undefined) row['tax_rate_ppm'] = patch.taxRatePpm
  if (patch.whtRatePpm !== undefined) row['wht_rate_ppm'] = patch.whtRatePpm
  if (patch.frozenLabels !== undefined) row['frozen_labels'] = patch.frozenLabels
  return row
}

// -------------------------------------------------------------------- items

export function toItem(row: Row): SavedItem {
  const price = row['last_price_minor']
  const currency = text(row['currency'])
  return {
    id: String(row['id']),
    companyId: String(row['company_id']),
    name: String(row['name'] ?? ''),
    timesUsed: minor(row['times_used']),
    ...omitNull({
      unit: text(row['unit']),
      barcode: text(row['barcode']),
      lastPrice:
        price === null || price === undefined || currency === undefined
          ? undefined
          : money(currency, minor(price)),
    }),
  }
}

export function fromItem(patch: Partial<SavedItem>): Row {
  return omitNull({
    company_id: patch.companyId,
    name: patch.name,
    unit: patch.unit,
    barcode: patch.barcode,
    times_used: patch.timesUsed,
    last_price_minor: patch.lastPrice?.minor,
    currency: patch.lastPrice?.currency,
  })
}

// ----------------------------------------------------------------- expenses

export function toExpense(row: Row): Expense {
  return {
    id: String(row['id']),
    companyId: String(row['company_id']),
    description: String(row['description'] ?? ''),
    amount: money(String(row['currency'] ?? 'NGN'), minor(row['amount_minor'])),
    spentOn: day(row['spent_on']) ?? '',
    ...omitNull({
      category: text(row['category']),
      photoAssetId: text(row['photo_asset_id']),
    }),
  }
}

export function fromExpense(patch: Partial<Expense>): Row {
  return omitNull({
    company_id: patch.companyId,
    description: patch.description,
    category: patch.category,
    currency: patch.amount?.currency,
    amount_minor: patch.amount?.minor,
    spent_on: patch.spentOn,
    photo_asset_id: patch.photoAssetId,
  })
}

// ------------------------------------------------------------------- assets

export function toAsset(row: Row): AssetRecord {
  return {
    id: String(row['id']),
    companyId: String(row['company_id']),
    kind: String(row['kind'] ?? 'signature') as AssetRecord['kind'],
    dataUrl: String(row['data_url'] ?? ''),
    createdAt: stamp(row['created_at']) ?? '',
  }
}

export function fromAsset(patch: Partial<AssetRecord>): Row {
  return omitNull({
    company_id: patch.companyId,
    kind: patch.kind,
    data_url: patch.dataUrl,
    created_at: patch.createdAt,
  })
}

// -------------------------------------------------------------- link tokens

export function toLinkToken(row: Row): LinkTokenRecord {
  return {
    documentId: String(row['document_id']),
    companyId: String(row['company_id']),
    tokenHash: String(row['token_hash'] ?? ''),
    expiresAt: stamp(row['expires_at']) ?? '',
    ...omitNull({ consumedAt: stamp(row['consumed_at']) }),
  }
}

export function fromLinkToken(patch: Partial<LinkTokenRecord>): Row {
  return omitNull({
    document_id: patch.documentId,
    company_id: patch.companyId,
    token_hash: patch.tokenHash,
    expires_at: patch.expiresAt,
    consumed_at: patch.consumedAt,
  })
}

// ----------------------------------------------------------------- payments

/**
 * A payment and its allocations are two tables and one fact (§E, §K).
 *
 * The domain type nests the allocations inside the payment because that is
 * what the money means: this much arrived, and this is what it settled. The
 * schema splits them because an allocation points at an invoice. So the
 * mapper takes both — there is no `toPayment(row)` that could invent the
 * allocations, and a payment mapped without them would read as unallocated
 * money, which is a different fact about someone's balance.
 */
export function toPayment(row: Row, allocations: readonly Row[] = []): Payment {
  const currency = String(row['currency'] ?? '')
  const id = String(row['id'])
  return {
    id,
    customerId: String(row['customer_id'] ?? ''),
    amount: money(currency, minor(row['amount_minor'])),
    paidAt: stamp(row['paid_at']) ?? '',
    method: String(row['method'] ?? ''),
    source: (text(row['source']) as Payment['source']) ?? 'manual',
    allocations: allocations.map((allocation) => toAllocation(allocation, currency)),
    ...omitNull({
      reference: text(row['reference']),
      externalEventId: text(row['external_event_id']),
      reversalOfId: text(row['reversal_of_id']),
    }),
  }
}

/**
 * The currency comes from the PAYMENT, because the allocations table has no
 * currency column — and should not: an allocation in a currency other than
 * the money that arrived is not a thing that can happen, and a second column
 * would be a second place for it to disagree (Rule #3).
 */
export function toAllocation(row: Row, currency: string): PaymentAllocation {
  return {
    id: String(row['id']),
    paymentId: String(row['payment_id']),
    invoiceId: String(row['invoice_id']),
    amount: money(currency, minor(row['amount_minor'])),
  }
}

export function fromPayment(patch: Partial<Payment> & { companyId?: string }): Row {
  return omitNull({
    company_id: patch.companyId,
    customer_id: patch.customerId,
    currency: patch.amount?.currency,
    amount_minor: patch.amount?.minor,
    paid_at: patch.paidAt,
    method: patch.method,
    reference: patch.reference,
    source: patch.source,
    external_event_id: patch.externalEventId,
    reversal_of_id: patch.reversalOfId,
  })
}

export function fromAllocation(
  allocation: Pick<PaymentAllocation, 'invoiceId' | 'amount'>,
): Row {
  return { invoice_id: allocation.invoiceId, amount_minor: allocation.amount.minor }
}

// ------------------------------------------------------------ share events

/**
 * A share event is an `audit_log` row (§M, §E).
 *
 * Not a table of its own: a share IS an action taken on a document, and the
 * audit log is append-only, which is exactly the right shape — a handoff
 * happened, and nothing later can un-happen it.
 */
export function toShareEvent(row: Row): ShareEvent {
  return {
    id: String(row['id']),
    companyId: String(row['company_id']),
    action: String(row['action']) as ShareEvent['action'],
    entity: 'document',
    recordId: String(row['record_id'] ?? ''),
    at: stamp(row['at']) ?? '',
    // 'none' rather than a guess at 'sheet': the fallback value must be the
    // one that claims the least about what happened (§M).
    channel: (text(row['channel']) as ShareEvent['channel']) ?? 'none',
    ...omitNull({
      deviceId: text(row['device_id']),
      actorId: text(row['user_id']),
    }),
  }
}

export function fromShareEvent(patch: Partial<ShareEvent>): Row {
  return omitNull({
    company_id: patch.companyId,
    action: patch.action,
    entity: patch.entity,
    record_id: patch.recordId,
    at: patch.at,
    channel: patch.channel,
    device_id: patch.deviceId,
    user_id: patch.actorId,
  })
}

// ------------------------------------------------------------- credit notes

/**
 * A credit note, and the invoice as it was when it was credited (§E, Rule #5).
 *
 * `invoice_snapshot` holds the reference and total of the invoice at the
 * moment of issue, not a live link to it. That is the point: the invoice is
 * frozen, but a credit note must still say what it credited even if the
 * document is later voided or the company's terminology changes under it.
 */
export function toCreditNote(row: Row): CreditNoteRecord {
  const currency = String(row['currency'] ?? '')
  const snapshot = json<{ reference?: string; totalMinor?: number }>(row['invoice_snapshot'], {})
  return {
    id: String(row['id']),
    companyId: String(row['company_id']),
    invoiceId: String(row['invoice_id']),
    amount: money(currency, minor(row['amount_minor'])),
    reference: String(row['reference'] ?? ''),
    reason: String(row['reason'] ?? ''),
    issuedAt: stamp(row['issued_at']) ?? '',
    invoiceReference: String(snapshot.reference ?? ''),
    invoiceTotal: money(currency, minor(snapshot.totalMinor)),
  }
}

export function fromCreditNote(patch: Partial<CreditNoteRecord>): Row {
  const row: Row = omitNull({
    company_id: patch.companyId,
    invoice_id: patch.invoiceId,
    // The currency lives in its own column, beside the amount, because minor
    // units alone are not money (Rule #3) — and reading it off the invoice
    // would be inferring it.
    currency: patch.amount?.currency,
    amount_minor: patch.amount?.minor,
    reference: patch.reference,
    reason: patch.reason,
    issued_at: patch.issuedAt,
  })
  if (patch.invoiceReference !== undefined || patch.invoiceTotal !== undefined) {
    row['invoice_snapshot'] = {
      reference: patch.invoiceReference ?? '',
      totalMinor: patch.invoiceTotal?.minor ?? 0,
    }
  }
  return row
}

// -------------------------------------------------------------- recurrences

/**
 * A monthly repeat (§L4).
 *
 * Dates go both ways as calendar days — `date` columns, never `timestamptz`.
 * A schedule that started "at 23:40 UTC" belongs to a different day in Lagos,
 * and §L4's periods are local.
 */
export function toRecurrence(row: Row): RecurrenceRecord {
  return {
    companyId: String(row['company_id']),
    sourceDocumentId: String(row['source_document_id']),
    dayOfMonth: minor(row['day_of_month']),
    startedOn: String(row['started_on']),
    ...omitNull({ endedOn: text(row['ended_on']) }),
  }
}

export function fromRecurrence(patch: Partial<RecurrenceRecord>): Row {
  return omitNull({
    source_document_id: patch.sourceDocumentId,
    company_id: patch.companyId,
    day_of_month: patch.dayOfMonth,
    started_on: patch.startedOn,
    ended_on: patch.endedOn,
  })
}

// ----------------------------------------------------------------- requests

/**
 * An enquiry, from the server's copy (0034_requests.sql).
 *
 * `line_items` and `pages` are jsonb, read whole: a request's lines are a list
 * the screen shows and nothing queries inside, and a page carries the asset id
 * of its image rather than the bytes.
 */
export function toRequest(row: Row): RequestRecord {
  return {
    id: String(row['id']),
    companyId: String(row['company_id']),
    number: String(row['number'] ?? ''),
    receivedAt: day(row['received_at']) ?? '',
    changedAt: stamp(row['changed_at']) ?? '',
    lineItems: Array.isArray(row['line_items']) ? (row['line_items'] as RequestLine[]) : [],
    pages: Array.isArray(row['pages']) ? (row['pages'] as RequestPage[]) : [],
    ...omitNull({
      customerId: text(row['customer_id']),
      // An empty name is an answer, "I will say later", and not the same as none.
      buyerName: typeof row['buyer_name'] === 'string' ? row['buyer_name'] : undefined,
      buyerReference: text(row['buyer_reference']),
      deliveryLocation: text(row['delivery_location']),
      deadlineAt: day(row['deadline_at']),
      quotationId: text(row['quotation_id']),
      version: minor(row['version']) === 0 ? undefined : minor(row['version']),
    }),
  }
}

export function fromRequest(patch: Partial<RequestRecord>): Row {
  return omitNull({
    company_id: patch.companyId,
    // `number` is deliberately absent from a PATCH's path but present on an
    // insert: it is the record's name, and renaming it would strand anything
    // written down. The repository never sends it twice.
    number: patch.number,
    customer_id: patch.customerId,
    buyer_name: patch.buyerName,
    buyer_reference: patch.buyerReference,
    delivery_location: patch.deliveryLocation,
    received_at: patch.receivedAt,
    deadline_at: patch.deadlineAt,
    changed_at: patch.changedAt,
    quotation_id: patch.quotationId,
    line_items: patch.lineItems,
    pages: patch.pages,
  })
}
