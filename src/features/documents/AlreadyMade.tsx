/** One just like this is here already: is another wanted? (owner, 30 Dec 2026). Closing it does nothing. */
import { useCompany } from '../../app/context'
import { format } from '../../domain/locale/data/strings'
import { Sheet } from '../../ui/Sheet'

export function AlreadyMade({ name, onOpen, onAnother, onClose }: { readonly name: string; readonly onOpen: () => void; readonly onAnother: () => void; readonly onClose: () => void }) {
  const { strings } = useCompany()
  const said = format(strings.documentTwin.title, { document: name })
  return (
    <Sheet label={said} onDismiss={onClose}>
      <h2 className="text-base font-semibold">{said}</h2>
      <p className="mt-1 text-sm">{strings.documentTwin.why}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" onClick={onOpen} className="raised tap-scale min-h-tap flex-1 rounded-full bg-gradient-to-b from-brand-light to-brand px-4 text-sm font-semibold text-white">
          {strings.documentTwin.open}
        </button>
        <button type="button" onClick={onAnother} className="raised tap-scale min-h-tap flex-1 rounded-full bg-surface px-4 text-sm font-semibold">
          {strings.documentTwin.another}
        </button>
      </div>
    </Sheet>
  )
}
