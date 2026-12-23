/** Which capture ports this build gets (§N). Everything runs on this device. */

import { browserReader } from './ocr'
import { type CapturePorts, unavailablePorts } from './port'

export const capturePorts = (): CapturePorts => ({
  speech: unavailablePorts('no_engine').speech,
  text: browserReader,
})
