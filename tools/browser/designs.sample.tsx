/** One long-named invoice, and one with nothing but a short name, on each of the sixteen designs, for `designs.test.ts` to measure. */

import { renderToStaticMarkup } from 'react-dom/server'

import { quantity } from '../../src/domain/documents/types'
import { DocumentPage } from '../../src/pdf/DocumentPage'
import { composeDocument } from '../../src/pdf/compose'
import { paginate } from '../../src/pdf/paginate'
import { TEMPLATES } from '../../src/pdf/templates'

const modelFor = (short: boolean) => composeDocument(
  {
    type: 'invoice',
    status: 'issued',
    currency: 'NGN',
    reference: 'INV-0042',
    issueDate: '2026-09-15',
    dueDate: '2026-10-15',
    lineItems: [
      { id: 'l1', description: 'Cement', quantityMilli: quantity(2), unitPriceMinor: 500_000, taxable: true },
    ],
    party: { name: 'Adeola Hardware and General Building Materials Limited', address: '14 Ogunlana Drive' },
    frozenLabels: null,
  },
  {
    profile: { locale: 'EN-NG' },
    branding: {
      name: short ? 'Sola Ventures' : 'Sola Ventures and Sons Trading, Haulage and General Supplies Company Limited',
      nameStyle: 'classic',
      logoSize: 'M',
      showLogo: false,
      ...(short ? {} : { address: 'Lagos Abeokuta Motor Road, Ifo', phone: '0803 555 0142' }),
    },
    columnLabels: { description: 'Description', quantity: 'Qty', amount: 'Amount', unit: 'Unit' },
  },
)

const model = modelFor(false)
const [page] = paginate(model, { rowsPerPage: 18, footerRowCost: 4 })

const drawn = (of: ReturnType<typeof modelFor>) => TEMPLATES.map((template) => ({
  name: template.name,
  style: template.headerStyle,
  html: renderToStaticMarkup(
    <DocumentPage
      model={of}
      template={template}
      page={page!}
      totalPages={1}
      formatAmount={() => '₦377,862.50'}
      currency="NGN"
      accent="#3b3486"
      continuedLabel=""
    />,
  ),
}))

export const DESIGNS = drawn(model)
/** Only a name: no address, no phone, no logo, as somebody on their first day. */
export const BARE = drawn(modelFor(true))
