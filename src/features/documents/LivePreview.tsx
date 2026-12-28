/**
 * The live preview above the design strip (§H).
 *
 * "Tapping a card re-renders the full preview instantly." The design step had
 * been passed `preview={null}` since it was written, so there was nothing to
 * re-render: sixteen designs, chosen blind, and the first sight of the choice
 * came a step later on Review.
 *
 * It is the FIRST page only. §H asks for a preview of the design, not a
 * readthrough of the document — and re-laying out a twelve-page invoice on
 * every tap of a thumbnail is the one way to make "instantly" untrue.
 *
 * The same `composeDocument` and the same `DocumentPage` as Review and as the
 * PDF, so what is previewed is what prints (Rule #5). A second renderer here
 * could disagree with the page that actually gets shared, which is the whole
 * class of bug §H's "one piece of state" clause exists to prevent.
 */

import type { ReactElement } from 'react'

import type { LocaleProfile } from '../../domain/locale/profile'
import { useCompany } from '../../app/context'
import { composeDocument, type ComposableDocument, type ComposeOptions } from '../../pdf/compose'
import { footerCostOf, paginate, rowsOn } from '../../pdf/paginate'
import { DocumentPage } from '../../pdf/DocumentPage'
import { templateById, type TemplateId } from '../../pdf/templates'
import { TYPE_PALETTE } from '../../ui'
import { formatMoney } from '../customers/formatMoney'
import { money } from '../../domain/money/money'

export interface LivePreviewProps {
  readonly document: ComposableDocument
  readonly templateId: TemplateId
  readonly composeOptions: Omit<ComposeOptions, 'profile'>
  readonly brandColour?: string
}


export function LivePreview(props: LivePreviewProps) {
  const { profile, strings } = useCompany()
  return documentSheets(props, profile, strings.common.next)[0] ?? null
}

/**
 * Every page of it. The preview shows the first and the PDF has them all, from
 * this one place, so the file is what was on the screen.
 */
export function documentSheets(
  { document, templateId, composeOptions, brandColour }: LivePreviewProps,
  profile: LocaleProfile,
  continuedLabel: string,
): ReactElement[] {
  const model = composeDocument(document, { ...composeOptions, profile })
  const pages = paginate(model, { rowsPerPage: rowsOn(templateById(templateId), model.type), footerRowCost: footerCostOf(model, templateById(templateId)) })
  return pages.map((page, index) => (
    <DocumentPage
      key={index}
      model={model}
      template={templateById(templateId)}
      page={page}
      totalPages={pages.length}
      formatAmount={(minor, currency) => formatMoney(money(currency, minor))}
      currency={document.currency}
      accent={brandColour ?? TYPE_PALETTE[document.type].accent}
      continuedLabel={continuedLabel}
    />
  ))
}
