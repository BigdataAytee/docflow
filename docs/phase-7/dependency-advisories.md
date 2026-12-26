# Dependency advisories

`npm audit --omit=dev` on 2026-12-26: **none.**

Until then `react-router-dom` stayed at 6.30.6, with two advisories that did not
apply and a note not to move to 7 for them alone: it would have touched every
route and the native back button. Since then there were two more, one rated high
(a long address can make matching slow), and the native app is gone. The move to
7.18.8 needed two words changed, and every suite passed.

Destinations are still built only by `src/app/paths.ts`, which encodes every
part, so none can be shaped by somebody outside.

## The check itself

Run `npm audit --omit=dev` before a release. It is deliberately not a CI gate: a
new advisory would turn every branch red for something nobody on it did, and a
check that blocks unrelated work is one people learn to bypass.
