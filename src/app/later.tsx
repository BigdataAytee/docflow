/**
 * Screens that arrive after the first one.
 *
 * The first visit used to fetch every screen before showing any, which over a
 * poor connection was most of three seconds. Home comes first now, and the
 * rest follow at once behind it, so by the time somebody taps they are here:
 * one that is here is drawn in the same breath, with no skeleton in between.
 */
import { useEffect, useState, type ComponentType } from 'react'

import { EmptyState, SkeletonList } from '../ui'
import { useCompany } from './context'

type Screens = Readonly<Record<string, ComponentType<never>>>

const all: { readonly load: () => Promise<unknown>; readonly soon: boolean }[] = []

let isUp = (): void => undefined
/** Settles once a screen is up and the others are here. Nothing big is fetched before it. */
export const settled = new Promise<void>((done) => {
  isUp = done
})

/**
 * Everything not here yet, once the first screen is up: what Home leads to, one
 * after the other, and then the rest. All at once, over a poor connection, the
 * one somebody taps arrives with the last of them.
 */
export async function fetchTheRest(): Promise<void> {
  // One that fails is asked for again when it is opened, and says so then.
  for (const { load } of all.filter(({ soon }) => soon)) await load().catch(() => undefined)
  await Promise.all(all.map(({ load }) => load().catch(() => undefined)))
  isUp()
}

/** `load` is one `import()`; the answer is that module's screens, by name. `soon`: a tap away from Home. */
export function later<M extends Screens>(load: () => Promise<M>, soon = false): <K extends keyof M & string>(name: K) => M[K] {
  let held: M | null = null
  const fetched = async (): Promise<M> => (held ??= await load())
  all.push({ load: fetched, soon })
  return <K extends keyof M & string>(name: K): M[K] => {
    function Later(props: object) {
      const [screens, setScreens] = useState(held)
      const [failed, setFailed] = useState(false)
      useEffect(() => {
        if (screens !== null) return
        let here = true
        fetched().then(
          (found) => here && setScreens(found),
          (cause: unknown) => {
            console.warn('A screen did not arrive:', cause)
            if (here) setFailed(true)
          },
        )
        return () => {
          here = false
        }
      }, [screens])
      if (screens !== null) {
        const Screen = screens[name] as ComponentType<object>
        return <Screen {...props} />
      }
      return failed ? <NotArrived /> : <Coming />
    }
    return Later as unknown as M[K]
  }
}

function Coming() {
  const { strings } = useCompany()
  return (
    <div className="px-4 py-6">
      <SkeletonList rows={4} label={strings.common.loading} />
    </div>
  )
}

function NotArrived() {
  const { strings } = useCompany()
  return (
    <div className="px-4 py-10">
      <EmptyState
        title={strings.nav.screenNotArrived}
        body={strings.nav.screenNotArrivedBody}
        // The whole page: a browser may remember that a part of it failed.
        action={
          <button
            type="button"
            onClick={() => globalThis.location.reload()}
            className="min-h-tap rounded-full bg-brand px-5 text-sm font-semibold text-white"
          >
            {strings.common.retry}
          </button>
        }
      />
    </div>
  )
}
