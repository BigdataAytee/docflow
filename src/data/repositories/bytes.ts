/** Payload bytes behind a `data:` URL, without decoding it. */
export function dataUrlBytes(url: string): number {
  const comma = url.indexOf(',')
  if (comma === -1) return 0

  const payload = url.slice(comma + 1)
  if (!/;base64$/i.test(url.slice(0, comma))) {
    // A plain (percent-encoded) data URL. Rare here, but counting it as zero
    // would quietly under-report a real file.
    return payload.length
  }

  // Four base64 characters carry three bytes; `=` padding carries none.
  const padding = payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0
  return Math.max(0, Math.floor((payload.length * 3) / 4) - padding)
}
