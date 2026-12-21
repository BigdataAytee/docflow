/**
 * Which capture ports this build gets (§N).
 *
 * A browser has no on-device engine this app is willing to use, so it gets
 * ports that say so — the buttons then explain themselves rather than failing
 * when pressed, which is §N's "never a dead button" and also what keeps
 * `npm run dev` honest: nothing here reaches for the network to make a demo
 * look better.
 *
 * DECIDED FROM THE `native` CLASS, not from an async platform probe. The
 * class is set once at boot by `src/main.tsx`, so this is a synchronous
 * answer available at render time — and a capture button must be able to say
 * whether it works BEFORE somebody presses it.
 */

import { type CapturePorts, unavailablePorts } from './port'
import { nativeCapturePorts } from './native'

export const capturePorts = (): CapturePorts =>
  document.documentElement.classList.contains('native')
    ? nativeCapturePorts()
    : unavailablePorts('not_native')
