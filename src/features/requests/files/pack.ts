/** Not worth touching somebody's file for less. */
export const WORTH = 0.9

/** All that comes out of it. Some PDFs leave a byte or two after the end, which a browser calls broken. */
export async function opened(bytes: Uint8Array): Promise<Uint8Array> {
  const reader = new Blob([new Uint8Array(bytes)]).stream().pipeThrough(new DecompressionStream('deflate')).getReader()
  const parts: Uint8Array[] = []
  try {
    for (let part = await reader.read(); !part.done; part = await reader.read()) parts.push(part.value)
  } catch {
    // Whether it is whole is counted by whoever asked.
  }
  return new Uint8Array(await new Blob(parts as BlobPart[]).arrayBuffer())
}

export const through = async (bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array<ArrayBuffer>> =>
  new Uint8Array(await new Response(new Blob([new Uint8Array(bytes)]).stream().pipeThrough(stream)).arrayBuffer())
