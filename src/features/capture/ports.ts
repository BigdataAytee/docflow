/** Which capture ports this build gets (§N). Everything runs on this device. */

import { browserReader } from './ocr'
import type { CapturePorts } from './port'
import { browserListener } from './speech'

export const capturePorts = (): CapturePorts => ({
  speech: browserListener,
  text: browserReader,
})
