/** What is done to the dots of a picture inside a PDF, and to nothing else (`small.worker.ts`). */

/** A PDF turns its pictures itself. What the camera wrote about which way up is not for it. */
export function withoutTurn(jpeg: Uint8Array): Uint8Array {
  let at = 2
  const kept: Uint8Array[] = [jpeg.subarray(0, 2)]
  while (at + 4 <= jpeg.length && jpeg[at] === 0xff && jpeg[at + 1] !== 0xda) {
    const end = at + 2 + ((jpeg[at + 2] ?? 0) << 8) + (jpeg[at + 3] ?? 0)
    if (jpeg[at + 1] !== 0xe1) kept.push(jpeg.subarray(at, end))
    at = end
  }
  kept.push(jpeg.subarray(at))
  const whole = new Uint8Array(kept.reduce((sum, part) => sum + part.length, 0))
  let to = 0
  for (const part of kept) {
    whole.set(part, to)
    to += part.length
  }
  return whole
}

/** Rows of a PNG say how they differ from the row above. Null when they are not that. */
export function unfiltered(rows: Uint8Array, wide: number, high: number, step: number): Uint8Array | null {
  const row = wide * step
  if (rows.length < (row + 1) * high) return null
  const out = new Uint8Array(row * high)
  for (let y = 0; y < high; y += 1) {
    const kind = rows[y * (row + 1)] ?? 0
    if (kind > 4) return null
    for (let x = 0; x < row; x += 1) {
      const to = y * row + x
      const [left, up, corner] = [x < step ? 0 : (out[to - step] ?? 0), y === 0 ? 0 : (out[to - row] ?? 0), x < step || y === 0 ? 0 : (out[to - row - step] ?? 0)]
      let guess = 0
      if (kind === 1) guess = left
      else if (kind === 2) guess = up
      else if (kind === 3) guess = (left + up) >> 1
      else if (kind === 4) {
        const near = left + up - corner
        const [a, b, c] = [Math.abs(near - left), Math.abs(near - up), Math.abs(near - corner)]
        guess = a <= b && a <= c ? left : b <= c ? up : corner
      }
      out[to] = (rows[y * (row + 1) + x + 1] ?? 0) + guess
    }
  }
  return out
}

export const SHADES = 16
/** Further off than this, on average, and somebody would see it: a photograph, not a page. */
const UNSEEN = 60

/**
 * A page of print is paper, ink and the few shades between. Kept as sixteen
 * colours, with every dot in its place, it is a third of what a photograph of
 * it would be and has nothing smeared. Null for what has more in it than that.
 */
export function fewColours(raw: Uint8Array, wide: number, high: number, step: number): { readonly palette: Uint8Array; readonly rows: Uint8Array } | null {
  const [count, red, green, blue] = [new Float64Array(32_768), new Float64Array(32_768), new Float64Array(32_768), new Float64Array(32_768)]
  const [g, b] = step === 3 ? [1, 2] : [0, 0]
  const dots = wide * high
  const bucket = (at: number): number => (((raw[at] ?? 0) >> 3) << 10) | (((raw[at + g] ?? 0) >> 3) << 5) | ((raw[at + b] ?? 0) >> 3)
  for (let dot = 0, at = 0; dot < dots; dot += 1, at += step) {
    const to = bucket(at)
    count[to]! += 1
    red[to]! += raw[at] ?? 0
    green[to]! += raw[at + g] ?? 0
    blue[to]! += raw[at + b] ?? 0
  }
  interface Shade { readonly of: number; readonly many: number; readonly rgb: readonly [number, number, number] }
  const shades: Shade[] = []
  count.forEach((many, of) => {
    if (many > 0) shades.push({ of, many, rgb: [red[of]! / many, green[of]! / many, blue[of]! / many] })
  })
  const middle = (box: readonly Shade[], axis: number): number => box.reduce((sum, { many, rgb }) => sum + many * rgb[axis]!, 0) / box.reduce((sum, { many }) => sum + many, 0)
  const spread = (box: readonly Shade[], axis: number): number => {
    const mean = middle(box, axis)
    return box.reduce((sum, { many, rgb }) => sum + many * (rgb[axis]! - mean) ** 2, 0)
  }
  // The box that is furthest from being one colour is cut, until there are enough.
  let boxes = [shades].map((box) => ({ box, by: [0, 1, 2].map((axis) => spread(box, axis)) }))
  while (boxes.length < SHADES) {
    const worst = boxes.reduce((a, z) => (Math.max(...z.by) > Math.max(...a.by) ? z : a))
    const most = Math.max(...worst.by)
    if (most <= 0) break
    const axis = worst.by.indexOf(most)
    const mean = middle(worst.box, axis)
    const halves = [worst.box.filter(({ rgb }) => rgb[axis]! <= mean), worst.box.filter(({ rgb }) => rgb[axis]! > mean)]
    if (halves.some((half) => half.length === 0)) break
    boxes = [...boxes.filter((one) => one !== worst), ...halves.map((box) => ({ box, by: [0, 1, 2].map((at) => spread(box, at)) }))]
  }
  if (boxes.reduce((sum, { by }) => sum + by.reduce((a, z) => a + z, 0), 0) / Math.max(1, dots) > UNSEEN) return null
  const palette = new Uint8Array(SHADES * 3)
  const index = new Uint8Array(32_768)
  boxes.forEach(({ box }, at) => {
    ;[0, 1, 2].forEach((axis) => (palette[at * 3 + axis] = Math.round(middle(box, axis))))
    for (const { of } of box) index[of] = at
  })
  // Two dots to a byte, and every row begins with a new one.
  const row = Math.ceil(wide / 2)
  const rows = new Uint8Array(row * high)
  for (let y = 0, at = 0; y < high; y += 1) for (let x = 0; x < wide; x += 1, at += step) rows[y * row + (x >> 1)]! |= index[bucket(at)]! << (x % 2 === 0 ? 4 : 0)
  return { palette, rows }
}
