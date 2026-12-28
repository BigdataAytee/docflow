/**
 * What a document made from one on a letterhead starts with: the same paper,
 * who it goes to, the order number and the tax number. From every other design
 * nothing is carried, as before (owner, 28 Dec 2026: "only that").
 */
import type { Company, DocumentRecord } from '../../data/repositories'
import { particularsOf, withParticular } from '../../domain/documents/particulars'
import { attentionOf } from '../../pdf/letterhead/sikky'
import { type TemplateId, mayUse, templateById, usualDesign } from '../../pdf/templates'
import { templateIdOf } from './composition'

type Draft = Omit<DocumentRecord, 'id' | 'companyId' | 'issuedReference' | 'frozenLabels'>

/** The letterhead a document is on, and nothing for one that is on none. */
export function paperOf(document: Pick<DocumentRecord, 'templateId'> | undefined): { readonly templateId?: TemplateId } {
  const templateId = templateIdOf(document?.templateId)
  return templateById(templateId).letterhead === true ? { templateId } : {}
}

/** The document a new one is made from, by whichever link it has. */
export const madeFrom = (draft: Partial<Draft>): string | undefined =>
  draft.supersedesId ?? draft.convertedFromId ?? draft.linkedInvoiceId ?? draft.billsBalanceOfId

/** A business with paper of its own starts everything on it (owner, 28 Dec 2026). Nobody else's drafts change. */
export const onUsual = (business: Company | null): { readonly templateId?: TemplateId } =>
  business?.letterhead === undefined || usualDesign(business) !== business.letterhead ? {} : { templateId: usualDesign(business) }

export function onSamePaper(from: DocumentRecord | null | undefined, draft: Draft, business: Company | null): Draft {
  if (draft.templateId !== undefined && !mayUse(templateIdOf(draft.templateId), business)) {
    const { templateId: _theirs, ...rest } = draft
    return rest
  }
  if (from === null || from === undefined || draft.templateId !== undefined) return draft
  const paper = paperOf(from)
  if (paper.templateId === undefined || !mayUse(paper.templateId, business)) return draft
  const { order, tin } = particularsOf(from.terms)
  const terms = draft.terms ?? withParticular(withParticular(undefined, 'tin', tin ?? ''), 'order', order ?? '')
  // Where a delivery went is not who a bill is for.
  const written = draft.deliveryAddress ?? (from.type === 'waybill' && draft.type !== 'waybill' ? undefined : from.deliveryAddress)
  // A quotation goes to who buys and a bill to who pays, unless somebody said who.
  const [first = '', ...rest] = (written ?? '').trim().split('\n')
  const to = [first.trim() === attentionOf(from.type) ? attentionOf(draft.type) : first, ...rest].join('\n')
  return { ...draft, ...paper, ...(terms === undefined ? {} : { terms }), ...(to === '' ? {} : { deliveryAddress: to }) }
}
