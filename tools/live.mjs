/**
 * The site itself, after a release: is the server's half answering at all? Asked
 * as nobody, so every answer is "signed out", and none of it costs anything. A
 * Worker that crashes does it here too, which is how one on every question would
 * have been seen the same minute (28 Dec 2026).
 *
 *   npm run test:live [-- https://some-other-address]
 */
const origin = (process.argv[2] ?? 'https://docflow.taiwoayodeji1995.workers.dev').replace(/\/$/, '')
const question = JSON.stringify({ messages: [{ role: 'user', content: 'Are you there?' }] })
const nobody = { authorization: 'Bearer nobody' }
const refused = (text) => text.includes('"signed_out"')
const CHECKS = [
  ['the app', '/', {}, (text) => text.includes('<div id="root"')],
  ['how the assistant stands', '/api/assistant', { headers: nobody }, refused],
  ['a question, answered as it is written', '/api/assistant', { method: 'POST', headers: { ...nobody, accept: 'text/event-stream' }, body: question }, refused],
  ['a question, answered at once', '/api/assistant', { method: 'POST', headers: nobody, body: question }, refused],
  ['how the reading of pictures stands', '/api/read', { headers: nobody }, refused],
  ['a picture', '/api/read', { method: 'POST', headers: nobody, body: '{"picture":"data:,"}' }, refused],
]
const results = await Promise.all(
  CHECKS.map(async ([what, path, how, isRight]) => {
    try {
      const answer = await fetch(origin + path, { ...how, signal: AbortSignal.timeout(20_000) })
      const text = await answer.text()
      return [answer.ok && isRight(text), what, `${answer.status} ${answer.ok ? '' : text.replace(/<[^>]*>|\s+/g, ' ').trim().slice(0, 80)}`]
    } catch (cause) {
      return [false, what, String(cause)]
    }
  }),
)
for (const [isRight, what, said] of results) console.log(isRight ? 'ok  ' : 'FAIL', what, said)
process.exit(results.every(([isRight]) => isRight) ? 0 : 1)
