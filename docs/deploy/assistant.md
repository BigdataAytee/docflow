# The assistant, and reading pictures

Both run in the Worker that serves the app (`worker/`), on Cloudflare's own
models through the `AI` binding in `wrangler.jsonc`. **There is no key, no other
company and nothing to set up**: pushing `main` deploys it. Do not deploy an
`assistant` or a `read-picture` function to Supabase.

## What is where

| | |
| --- | --- |
| `worker/index.ts` | the two addresses, `/api/assistant` and `/api/read` |
| `worker/rules.ts`, `worker/read.ts` | what each decides |
| `worker/prompt.ts`, `worker/tools.ts` | what the assistant is told, and all it can do |
| `worker/model.ts` | which model, and what it costs |
| `worker/counter.ts` | the day's count, the owners' switches and "My settings", in one Durable Object |
| `worker/account.ts` | who is asking: Supabase is asked with the person's own token |

The Worker has no key to the database. The assistant's tools run in the
browser, over what the person may already see.

## The model

`@cf/google/gemma-4-26b-a4b-it`, for both. Neurons for a million tokens:

| Model | In | Out | Tools | Pictures |
| --- | --- | --- | --- | --- |
| **Gemma 4 26B** | 9,091 | 27,273 | yes | yes |
| Llama 3.3 70B | 26,668 | 204,805 | yes | no |
| Llama 4 Scout 17B | 24,545 | 77,273 | yes | yes |
| Mistral Small 3.1 24B | 31,876 | 50,488 | yes | yes |

One model does both jobs, reads a long conversation, and costs a third of Llama
3.3 70B for what it is sent and about an eighth for what it writes.

## The day's allowance

10,000 Neurons a day for the whole Cloudflare account, free, starting again at
midnight UTC. The most a question could cost is counted before it is asked and
put right after. At the end the assistant says so and rests. A preview keeps a count of its own but spends
the same allowance. The count is not shown to anybody.

**Sikky's own account has no limit of ours** (`companies.letterhead`, so once
`sikky-letterhead.sql` has been run), only Cloudflare's own. On Cloudflare's
free plan that is the same 10,000 a day, refused after that and never charged. On
the Workers Paid plan it goes on, at $0.011 for each 1,000 Neurons past them.

It thinks before it answers a question, up to `MAX_THINKING_TOKENS`, and that is
most of the wait and the cost. It does not before making or changing a document,
unless something it sent was refused (`thinks`). Where there is no whole answer
it is asked once more the other way.

A question is about 7,600 tokens, 70 Neurons before the answer: some 7,000 are
the instructions and the list of tools, the same every time, and 300 to 900 are
the conversation. That part does not grow: the last three exchanges as they were
said, and a short running state the app keeps (`src/app/assistant/threads.ts`)
for everything before. An estimate, at four letters to a token, over a
conversation of fourteen messages.

To stop anybody using all of it: thirty questions a minute for each person
(`A_MINUTE`).

## Switching it off

The owner, in Settings, Data & sync: one switch for the assistant and one for
pictures, for the whole business.

## When something is wrong

In the Cloudflare dashboard open the Worker, then Logs. What was asked is never
written there, only why it was not answered.
