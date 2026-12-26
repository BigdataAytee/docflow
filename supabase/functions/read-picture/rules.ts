/**
 * What `read-picture` decides, apart from where it runs, so the app's own
 * tests drive all of it with a pretend Google and a pretend database.
 */

/** Google's free allowance each month. Past it a picture is read on the device. */
export const FREE_READS = 1_000
/** A page made small is a tenth of this. */
export const MAX_PICTURE_BYTES = 4 * 1024 * 1024
/** The phone gives up a little later, and reads it itself. */
export const GOOGLE_MS = 9_000

const ASK = 'https://vision.googleapis.com/v1/images:annotate'

export interface Word {
  readonly t: string
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

export type Why = 'signed_out' | 'no_key' | 'spent' | 'too_often' | 'too_big' | 'off' | 'not_yours' | 'failed'

export type Reply =
  | { readonly ok: true; readonly text: string; readonly words: readonly Word[]; readonly sure: number; readonly used: number; readonly limit: number }
  | { readonly ok: true; readonly ready: boolean; readonly on: boolean; readonly owner: boolean; readonly used: number; readonly limit: number }
  | { readonly ok: false; readonly reason: Why }

export interface Person {
  readonly user: string
  readonly company: string
  readonly owner: boolean
}

export interface Deps {
  /** Who holds this token, when they belong to a business. The anon key does not. */
  readonly personOf: (token: string) => Promise<Person | null>
  /** The owner's one switch for the whole business. */
  readonly isOn: (company: string) => Promise<boolean>
  readonly turn: (person: Person, on: boolean) => Promise<void>
  /** Google's key. Never sent back, never logged. */
  readonly key: string | undefined
  readonly limit: number
  /** One more than were used, or null when none are left. */
  readonly take: (limit: number) => Promise<number | null>
  readonly giveBack: () => Promise<void>
  readonly used: () => Promise<number>
  readonly tooOften: (user: string) => Promise<boolean>
  readonly fetch: typeof fetch
}

interface Box {
  readonly vertices?: readonly { readonly x?: number; readonly y?: number }[]
}
interface Answered {
  readonly responses?: readonly {
    readonly error?: { readonly message?: string }
    readonly fullTextAnnotation?: {
      readonly text?: string
      readonly pages?: readonly {
        readonly width?: number
        readonly height?: number
        readonly blocks?: readonly {
          readonly paragraphs?: readonly {
            readonly words?: readonly { readonly boundingBox?: Box; readonly confidence?: number; readonly symbols?: readonly { readonly text?: string }[] }[]
          }[]
        }[]
      }[]
    }
  }[]
}

/** The words, where each is as a share of the page, and how sure Google was. */
export function readAnswer(body: Answered): { text: string; words: Word[]; sure: number } | null {
  const [first] = body.responses ?? []
  // It answers 200 with the fault inside.
  if (first === undefined || first.error !== undefined) return null
  const words: Word[] = []
  let sure = 0
  for (const page of first.fullTextAnnotation?.pages ?? []) {
    const { width = 0, height = 0 } = page
    for (const word of (page.blocks ?? []).flatMap((block) => block.paragraphs ?? []).flatMap((paragraph) => paragraph.words ?? [])) {
      const t = (word.symbols ?? []).map((symbol) => symbol.text ?? '').join('')
      const corners = word.boundingBox?.vertices ?? []
      if (t === '' || corners.length === 0 || width === 0 || height === 0) continue
      // A side at nought is left out of the answer altogether.
      const xs = corners.map((corner) => corner.x ?? 0)
      const ys = corners.map((corner) => corner.y ?? 0)
      const [left, top] = [Math.min(...xs), Math.min(...ys)]
      words.push({ t, x: left / width, y: top / height, w: (Math.max(...xs) - left) / width, h: (Math.max(...ys) - top) / height })
      sure += word.confidence ?? 1
    }
  }
  return { text: (first.fullTextAnnotation?.text ?? '').trim(), words, sure: words.length === 0 ? 1 : sure / words.length }
}

function base64(bytes: Uint8Array): string {
  let text = ''
  for (let at = 0; at < bytes.length; at += 32_768) text += String.fromCharCode(...bytes.subarray(at, at + 32_768))
  return btoa(text)
}

/**
 * 'refused' is Google saying no, which it does not charge for. 'lost' is no
 * answer in time: it may have read it all the same, so that one stays counted.
 */
async function askGoogle(picture: Uint8Array, key: string, deps: Deps): Promise<NonNullable<ReturnType<typeof readAnswer>> | 'refused' | 'lost'> {
  try {
    const answer = await deps.fetch(ASK, {
      method: 'POST',
      // In a header: a key in an address is a key in every log on the way.
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        requests: [{ image: { content: base64(picture) }, features: [{ type: 'DOCUMENT_TEXT_DETECTION' }] }],
      }),
      signal: AbortSignal.timeout(GOOGLE_MS),
    })
    if (!answer.ok) {
      console.warn('Google would not read a picture:', answer.status)
      return 'refused'
    }
    return readAnswer((await answer.json()) as Answered) ?? 'refused'
  } catch {
    return 'lost'
  }
}

/** GET says how it stands. POST reads the picture it is given, or, given `{ on }`, turns the switch. */
export async function answer(request: Request, deps: Deps): Promise<Reply> {
  const token = (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  const person = token === '' ? null : await deps.personOf(token)
  if (person === null) return { ok: false, reason: 'signed_out' }

  const { key, limit } = deps
  const ready = key !== undefined && key !== ''
  if (request.method === 'GET') return { ok: true, ready, on: await deps.isOn(person.company), owner: person.owner, used: await deps.used(), limit }
  if ((request.headers.get('content-type') ?? '').startsWith('application/json')) {
    if (!person.owner) return { ok: false, reason: 'not_yours' }
    const said = (await request.json().catch(() => null)) as { readonly on?: unknown } | null
    if (typeof said?.on !== 'boolean') return { ok: false, reason: 'failed' }
    await deps.turn(person, said.on)
    return { ok: true, ready, on: said.on, owner: true, used: await deps.used(), limit }
  }
  if (!ready) return { ok: false, reason: 'no_key' }
  // Asked here and not only on the phone: an old tab does not know it was switched off.
  if (!(await deps.isOn(person.company))) return { ok: false, reason: 'off' }

  if (Number(request.headers.get('content-length') ?? '0') > MAX_PICTURE_BYTES) return { ok: false, reason: 'too_big' }
  const picture = new Uint8Array(await request.arrayBuffer())
  if (picture.length > MAX_PICTURE_BYTES || picture.length === 0) return { ok: false, reason: 'too_big' }
  if (await deps.tooOften(person.user)) return { ok: false, reason: 'too_often' }

  const used = await deps.take(limit)
  if (used === null) return { ok: false, reason: 'spent' }
  const seen = await askGoogle(picture, key, deps)
  if (seen === 'refused' || seen === 'lost') {
    if (seen === 'refused') await deps.giveBack()
    return { ok: false, reason: 'failed' }
  }
  return { ok: true, ...seen, used, limit }
}
