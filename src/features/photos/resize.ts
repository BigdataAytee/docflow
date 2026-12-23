/**
 * Making a phone photograph small enough to sync (§M, §G).
 *
 * §G puts "add photo" on a delivery and a receipt photo on an expense, and §M
 * puts both inside what airplane mode has to support: "airplane-mode restart
 * preserves documents, photos, signatures, payments", and "pending local
 * photos remain visible before upload".
 *
 * A photo straight off a modern phone is 3–8 MB. Storing that is the easy
 * thing and the wrong one: every photo eventually uploads, on whatever
 * connection the owner actually has, and §M's asset uploads "resume and
 * verify hashes" because that connection is assumed to be bad. A delivery
 * photo has to be LEGIBLE — the stack of bags, the gate, the plate number —
 * not archival. 1600px on the long edge at JPEG 0.8 reads perfectly at A4 and
 * lands around a tenth of the size.
 *
 * The arithmetic lives here, apart from the canvas, so the rule that decides
 * what a photo becomes is testable without a browser. `encode` is the thin
 * part that needs one.
 */

export interface Size {
  readonly width: number
  readonly height: number
}

/** Long edge, in pixels. A delivery photo is read, not enlarged. */
export const MAX_EDGE = 1600
/** JPEG quality. Above this the file grows faster than the detail does. */
export const QUALITY = 0.8

/**
 * The size this photo should be stored at.
 *
 * Never ENLARGES: a small photo blown up to 1600px is a bigger file carrying
 * no more information. Aspect ratio is kept exactly, and a rounded dimension
 * never reaches zero — a 4000×1 panorama is a strange photo, not a crash.
 */
export function targetSize(source: Size, maxEdge: number = MAX_EDGE): Size {
  const longest = Math.max(source.width, source.height)
  if (longest <= 0) return { width: 0, height: 0 }
  if (longest <= maxEdge) return { width: source.width, height: source.height }

  const scale = maxEdge / longest
  return {
    width: Math.max(1, Math.round(source.width * scale)),
    height: Math.max(1, Math.round(source.height * scale)),
  }
}

export class PhotoError extends Error {
  constructor(readonly field: 'not_an_image' | 'unreadable' | 'no_canvas') {
    super(`A photo could not be read (${field}).`)
    this.name = 'PhotoError'
  }
}

/** Everything this module accepts. A delivery photo is a photograph. */
export const ACCEPTED = 'image/*'

export const isImage = (type: string): boolean => type.startsWith('image/')

/**
 * A chosen file as a stored-ready data URL.
 *
 * Re-encoded rather than passed through, which also drops EXIF — a delivery
 * photo carries the goods, not the owner's GPS track. Orientation is applied
 * by `createImageBitmap` before that happens, so a portrait photo does not
 * arrive sideways with its rotation tag stripped.
 */
export async function shrinkImage(file: Blob, maxEdge: number = MAX_EDGE): Promise<string> {
  return shrinkAs(file, maxEdge, 'image/jpeg', QUALITY)
}

/**
 * Long edge for the PAGE OF AN ENQUIRY, which is a different kind of picture.
 *
 * A delivery photo is glanced at once: did the bags arrive, is that the gate.
 * A request page is a DOCUMENT — somebody will come back to it in a week to
 * check a part number against what they quoted, and a phone screenshot of an
 * email is small type to begin with. At 1600 a 2532px screenshot lands at
 * 0.63x and 12px type falls to around seven, which is where a reader starts
 * squinting and the recogniser starts guessing. 2000 keeps it at about
 * four-fifths, and the quality is raised because JPEG at 0.8 puts its
 * artefacts exactly on the edges of letters.
 */
export const PAGE_EDGE = 2000
/**
 * And never narrower than this, however long the page is.
 *
 * A scrolling screenshot of an email is 1080 wide and nine screens tall. Held
 * to 2000 on the LONG edge it came out 240 wide, which is a ribbon nobody and
 * no recogniser can read — and every word on it is what the search is for.
 */
export const PAGE_WIDTH = 1080
/** Past this a phone's canvas gives up and returns nothing at all. */
export const PAGE_LONGEST = 12_000

export function pageSize(source: Size): Size {
  const longest = Math.max(source.width, source.height)
  const shortest = Math.min(source.width, source.height)
  if (longest <= 0) return { width: 0, height: 0 }
  const scale = Math.min(
    1,
    PAGE_LONGEST / longest,
    Math.max(PAGE_EDGE / longest, PAGE_WIDTH / shortest),
  )
  return targetSize(source, Math.round(longest * scale))
}

/** Letters, not foliage: the ringing shows on type long before it shows on a photograph. */
export const PAGE_QUALITY = 0.88

/** The page of an enquiry, kept legible enough to read it again later. */
export async function shrinkPage(file: Blob): Promise<string> {
  const canvas = await shrunk(file, pageSize)
  // Not `toDataURL`, which packs the picture while the page stands still.
  const packed = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', PAGE_QUALITY))
  if (packed === null) throw new PhotoError('no_canvas')
  return dataUrlOf(packed)
}

export const dataUrlOf = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error ?? new Error('unreadable'))
    reader.readAsDataURL(blob)
  })

export function blobOf(dataUrl: string): Blob {
  const [head = '', payload = ''] = dataUrl.split(',', 2)
  const bytes = Uint8Array.from(atob(payload), (char) => char.charCodeAt(0))
  return new Blob([bytes], { type: /^data:([^;,]+)/.exec(head)?.[1] ?? '' })
}

/** Three to a row on a phone at 3x, with a little over for the gallery's. */
export const THUMB_WIDTH = 360
export const THUMB_HEIGHT = 480
export const THUMB_QUALITY = 0.7

/**
 * How much of a page its thumbnail shows: full width, cut from the TOP.
 *
 * A scrolling screenshot is six screens tall. Shrunk whole it is a grey
 * ribbon; its first screen is the part somebody recognises.
 */
export function thumbCrop(source: Size): { readonly from: Size; readonly to: Size } {
  const scale = Math.min(1, THUMB_WIDTH / Math.max(1, source.width))
  const tall = Math.min(source.height, THUMB_HEIGHT / scale)
  return {
    from: { width: source.width, height: tall },
    to: {
      width: Math.max(1, Math.round(source.width * scale)),
      height: Math.max(1, Math.round(tall * scale)),
    },
  }
}

/** The gallery's picture of a page, from the page as it was stored. */
export async function thumbOf(dataUrl: string): Promise<string> {
  const bitmap = await createImageBitmap(blobOf(dataUrl))
  try {
    const { from, to } = thumbCrop(bitmap)
    const canvas = document.createElement('canvas')
    canvas.width = to.width
    canvas.height = to.height
    const context = canvas.getContext('2d')
    if (context === null) throw new PhotoError('no_canvas')
    context.drawImage(bitmap, 0, 0, from.width, from.height, 0, 0, to.width, to.height)
    return canvas.toDataURL('image/jpeg', THUMB_QUALITY)
  } finally {
    bitmap.close()
  }
}

/**
 * The one encoder. Every size and format this app stores goes through it.
 *
 * Three copies of "decode, measure, draw, encode" had already been written,
 * differing only in a number — which is three places for the EXIF-dropping
 * re-encode and the orientation fix to drift apart.
 */
async function shrinkAs(
  file: Blob,
  maxEdge: number,
  mime: 'image/jpeg' | 'image/png',
  quality?: number,
): Promise<string> {
  const canvas = await shrunk(file, (source) => targetSize(source, maxEdge))
  return quality === undefined ? canvas.toDataURL(mime) : canvas.toDataURL(mime, quality)
}

async function shrunk(file: Blob, sizeFor: (source: Size) => Size): Promise<HTMLCanvasElement> {
  if (!isImage(file.type)) throw new PhotoError('not_an_image')

  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new PhotoError('unreadable')
  }

  const size = sizeFor({ width: bitmap.width, height: bitmap.height })
  const canvas = document.createElement('canvas')
  canvas.width = size.width
  canvas.height = size.height
  const context = canvas.getContext('2d')
  if (context === null) {
    bitmap.close()
    throw new PhotoError('no_canvas')
  }
  context.drawImage(bitmap, 0, 0, size.width, size.height)
  bitmap.close()

  return canvas
}

/* ------------------------------------------------------- line-item photos */

/**
 * A picture of the goods, sized for the page it prints on (§I, §M, Rule #1).
 *
 * SIZED FOR WHAT THE RECIPIENT DOES WITH IT. The picture is drawn 180px wide
 * on a page whose coordinate space is A4 at 96dpi — about 47mm on paper — and
 * the person receiving the PDF opens it to look at the goods and, often
 * enough, zooms in to check them. 640px across that box is roughly three and
 * a half times the print resolution, which stays clean when they do.
 *
 * It was 320px, for a 34px stamp of a thumbnail that nobody could make out.
 * A picture too small to read is weight in the file for nothing, so growing
 * the one on the page had to bring this with it.
 *
 * STILL A FRACTION OF THE ORIGINAL, and the reason is the trader rather than
 * the byte count. These go out over WhatsApp on metered data with poor
 * signal: a phone photograph is 3–8MB, and a document carrying eight of them
 * is not a slow PDF, it is a PDF that never gets sent. 640px at quality 0.7
 * lands around a twentieth of that and still bears zooming.
 *
 * ONE ASSET, not an original and a thumbnail. Keeping the full-resolution
 * photograph as well would double what syncs for the people who can least
 * afford it, to serve a zoom this size already covers.
 */
export const ITEM_PHOTO_MAX_EDGE = 640
/** Still below a delivery photo's: the page is not an archive. */
export const ITEM_PHOTO_QUALITY = 0.7

/**
 * The ceiling a stored picture must come in under, in data-URL characters.
 *
 * Roughly 120 KB of base64, about 90 KB of JPEG — comfortably above what
 * 640px at quality 0.7 produces for a photograph, and still low enough that a
 * document carrying several of them sends over a bad connection. It exists so
 * the budget is a number something can fail against rather than an intention
 * in a comment, and it moved when the picture did.
 */
export const ITEM_PHOTO_BUDGET = 120_000

export async function shrinkItemPhoto(file: Blob): Promise<string> {
  return shrinkAs(file, ITEM_PHOTO_MAX_EDGE, 'image/jpeg', ITEM_PHOTO_QUALITY)
}

/* ------------------------------------------------------------------ logos */

/**
 * A chosen logo as a stored-ready data URL (§F, §G).
 *
 * Two differences from a photograph, both of which matter on a document:
 *
 *  · **PNG, not JPEG.** A logo is usually transparent, and JPEG has no alpha
 *    — a mark re-encoded as JPEG arrives with a hard white rectangle behind
 *    it, which is invisible on the printed page's white holder and obvious on
 *    Home's blue header. Transparency is part of the artwork.
 *  · **512px, not 1600.** The largest a logo is ever drawn is the printed
 *    holder at `LOGO_SCALE.L`, well under 200px. A delivery photo is evidence
 *    and wants detail; a logo is a mark and wants to be small, because it is
 *    carried by every document and every sync.
 */
export const LOGO_MAX_EDGE = 512

export async function shrinkLogo(file: Blob): Promise<string> {
  return shrinkAs(file, LOGO_MAX_EDGE, 'image/png')
}
