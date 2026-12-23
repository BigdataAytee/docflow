/** Which capture ports this build gets (§N). */

import { type CapturePorts, unavailablePorts } from './port'

export const capturePorts = (): CapturePorts => unavailablePorts('no_engine')
