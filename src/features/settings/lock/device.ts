/**
 * The device's own lock, asked for through the browser (WebAuthn).
 *
 * Nothing is sent anywhere and there is no server to check with: the answer
 * wanted is only whether the person in front of the device can open it.
 */
import { inTime } from '../../../web/inTime'
import type { Authenticator } from './lock'

const ASKING_MS = 60_000
/** Browsers give up by themselves; this is for one that does not. */
const GIVE_UP_MS = ASKING_MS + 10_000
/** "The person was verified", in the byte after the site's hash. */
const VERIFIED = 0x04

const random = (length: number): Uint8Array<ArrayBuffer> => crypto.getRandomValues(new Uint8Array(length))
const toText = (bytes: ArrayBuffer): string => btoa(String.fromCharCode(...new Uint8Array(bytes)))
const fromText = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0))

export const deviceLock: Authenticator = {
  async available() {
    // Inside somebody else's page a browser refuses, after saying that it can.
    if (globalThis.PublicKeyCredential === undefined || globalThis.top !== globalThis.self) return false
    try {
      return await inTime(PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(), 5_000)
    } catch {
      return false
    }
  },
  async enrol() {
    try {
      const made = await inTime(
        navigator.credentials.create({
          publicKey: {
            challenge: random(32),
            rp: { name: 'DocFlow' },
            // Random: whose phone it is is nobody's business but theirs.
            user: { id: random(16), name: 'DocFlow', displayName: 'DocFlow' },
            pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
            authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
            timeout: ASKING_MS,
          },
        }),
        GIVE_UP_MS,
      )
      return made === null ? null : toText((made as PublicKeyCredential).rawId)
    } catch {
      return null
    }
  },
  async verify(keyId) {
    try {
      const answer = await inTime(
        navigator.credentials.get({
          publicKey: {
            challenge: random(32),
            allowCredentials: [{ type: 'public-key', id: fromText(keyId), transports: ['internal'] }],
            userVerification: 'required',
            timeout: ASKING_MS,
          },
        }),
        GIVE_UP_MS,
      )
      if (answer === null) return false
      const { authenticatorData } = (answer as PublicKeyCredential).response as AuthenticatorAssertionResponse
      return ((new Uint8Array(authenticatorData)[32] ?? 0) & VERIFIED) !== 0
    } catch {
      return false
    }
  },
}
