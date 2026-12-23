/** Longer than any page takes, on a slow phone. After it, "try again". */
const PATIENCE_MS = 90_000

/** The same work, or a refusal: a reader that stops answering must not be waited on for ever. */
export const inTime = <T,>(work: Promise<T>): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('took too long')), PATIENCE_MS)
  })
  return Promise.race([work, late]).finally(() => clearTimeout(timer))
}
