/**
 * A hash of the image itself, so the same screenshot is only ever one page.
 *
 * The duplicate a trader actually makes is this one: the RFQ comes in, they
 * screenshot it, add it, and an hour later — not sure whether it saved — add
 * it again. Nothing about the text distinguishes those two; the BYTES are
 * identical, so the bytes are what is compared.
 *
 * SHA-256, not a cheap 32-bit hash. The consequence of a collision here is not
 * a wrong total, it is a REFUSAL: "this screenshot is already on REQ-0012",
 * said about a page that is nothing of the sort, with no way for the owner to
 * argue. A false positive costs somebody their enquiry, so the hash has to be
 * one that does not have them.
 *
 * `crypto.subtle` is present in every browser this ships to, in the WebView,
 * and in Node for the tests. Where it is somehow absent this returns null and
 * the page is stored WITHOUT a fingerprint: a page with no fingerprint is
 * never claimed to be a duplicate (`types.ts`), which is the safe direction to
 * fail in.
 */

/** The `data:` URL's payload, without the `data:image/jpeg;base64,` header. */
function payloadOf(dataUrl: string): string {
  const comma = dataUrl.indexOf(',')
  return comma === -1 ? dataUrl : dataUrl.slice(comma + 1)
}

/**
 * The fingerprint of one image, or null if this platform cannot compute one.
 *
 * Hashes the PAYLOAD rather than the whole URL so that the same picture stored
 * once as `image/jpeg` and once as `image/jpg` still matches itself — the
 * header is metadata about the bytes, not the bytes.
 */
export async function fingerprintOf(source: string | Uint8Array<ArrayBuffer>): Promise<string | null> {
  const subtle = globalThis.crypto?.subtle
  if (subtle === undefined) return null

  const bytes = typeof source === 'string' ? new TextEncoder().encode(payloadOf(source).trim()) : source
  if (bytes.length === 0) return null
  const digest = await subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}
