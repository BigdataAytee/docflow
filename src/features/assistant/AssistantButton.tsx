/** The way in, on Home. It breathes a few times on arriving and then is still. */
import { useCompany } from '../../app/context'
import { Icon } from '../../ui'

export function AssistantButton({ onOpen }: { onOpen: () => void }) {
  const { strings } = useCompany()
  return (
    <button
      type="button"
      onClick={onOpen}
      className="assistant-glow tap-scale fixed bottom-[calc(max(1.125rem,env(safe-area-inset-bottom))+5.25rem)] end-4 z-20 flex size-[4.25rem] flex-col items-center justify-center gap-0.5 rounded-full bg-gradient-to-b from-brand-light to-brand text-white md:bottom-6 md:end-6"
    >
      <Icon name="sparkles" size={1.5} />
      <span className="text-[10.5px] font-semibold leading-none">{strings.assistant.title}</span>
    </button>
  )
}
