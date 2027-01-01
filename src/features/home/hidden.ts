/** Whether the sums on Home are covered, on this device: it is about who can see this screen. */
const KEY = 'docflow.hideMoney'

export function readHidden(): boolean {
  try {
    return globalThis.localStorage?.getItem(KEY) === '1'
  } catch {
    return false
  }
}

export function keepHidden(isHidden: boolean): void {
  try {
    if (isHidden) globalThis.localStorage?.setItem(KEY, '1')
    else globalThis.localStorage?.removeItem(KEY)
  } catch {
    // It still covers them; it just will not be remembered.
  }
}
