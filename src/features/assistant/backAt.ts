/** When Cloudflare answers again after a day's end: the next midnight in Greenwich, by the clock here. */
export function backAt(now: Date): string {
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1))
  return next.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
}
