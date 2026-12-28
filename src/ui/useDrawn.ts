/**
 * LONG LISTS, DRAWN AS THEY ARE REACHED.
 *
 * Three hundred rows took longer to build than anybody took to read the first
 * six. A screenful or two is drawn at once and more as the end comes near, a few
 * at a time, because all of them are built inside one frame of somebody's scroll;
 * `row-lazy` then spares the browser the ones that have scrolled away. How far
 * somebody got is remembered, so coming back lands them where they were.
 */

import { useEffect, useRef, useState, type RefObject } from 'react'

const FIRST = 24
const STEP = 12
const reached = new Map<string, number>()

export interface Drawn {
  readonly count: number
  /** Goes on something just after the last row. */
  readonly end: RefObject<HTMLDivElement>
}

/** `list` names it, for coming back. `key` is what it shows: a new search starts again. */
export function useDrawn(total: number, list: string, key = ''): Drawn {
  const end = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState({ key, count: key === '' ? (reached.get(list) ?? FIRST) : FIRST })
  // Nothing to say when the end is near means everything is drawn.
  const able = typeof IntersectionObserver !== 'undefined'
  const count = !able ? total : shown.key === key ? shown.count : FIRST

  useEffect(() => {
    if (!able || count >= total || end.current === null) return
    const watch = new IntersectionObserver(
      (entries) => {
        // The LAST: they queue, and the first may be from before the scroll.
        const seen = entries.at(-1)
        if (seen?.isIntersecting !== true) return
        if (key === '') reached.set(list, count + STEP)
        setShown({ key, count: count + STEP })
      },
      // Two screens early, so nobody ever reaches a bare end.
      { rootMargin: '200% 0px' },
    )
    watch.observe(end.current)
    return () => watch.disconnect()
  }, [able, count, total, key, list])

  return { count: Math.min(count, total), end }
}
