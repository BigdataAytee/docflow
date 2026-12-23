import { useEffect, useState } from 'react'

/** Whether somebody is in the middle of a word: a question can wait for them. */
export function useTyping(): boolean {
  const [typing, setTyping] = useState(false)
  useEffect(() => {
    const look = (): void =>
      setTyping(document.activeElement?.matches('input:not([type="file"]), textarea') === true)
    // After the focus has gone wherever it is going. `keyup` and `click` too: a
    // box that is TAKEN AWAY as it is answered leaves no word of it in Chrome.
    const soon = (): void => void setTimeout(look)
    const moments = ['focusin', 'focusout', 'keyup', 'click'] as const
    for (const moment of moments) document.addEventListener(moment, soon)
    return () => {
      for (const moment of moments) document.removeEventListener(moment, soon)
    }
  }, [])
  return typing
}
