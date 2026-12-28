# Turning the assistant on

The assistant answers questions about your records and prepares quotations from
enquiries. It runs on Claude, from Anthropic, and **it costs money for each
question**, so there is a limit it cannot go past.

Until this is done the button is on Home all the same. Tapped, it says that it
needs setting up, and tells the owner which of the names below are missing.
Everything else works without it.

It needs the app to be connected to your Supabase project, because the key is
kept there and only somebody signed in to a business may use it.

## 1. At Anthropic

1. Open <https://platform.claude.com>, sign up, and add credit under **Billing**.
2. **Limits**: set a monthly spend limit there too. DocFlow keeps its own; this
   is the second lock on the door.
3. **API keys**, **Create key**, call it `docflow`. Copy it. Paste it only in
   step 2 below: not in a chat, an email or the code.

## 2. At Supabase

In the dashboard, **Edge Functions**, **Secrets**, add:

| Name | Value |
| --- | --- |
| `ANTHROPIC_API_KEY` | the key |
| `ASSISTANT_MODEL` | the model's id, exactly as Anthropic's list of models writes it |
| `ASSISTANT_PRICES` | its four prices in dollars for a million tokens, with commas: input, output, cache write, cache read |
| `ASSISTANT_MONTHLY_USD` | the most it may spend in a month. `10` when you leave it out |

The prices are what the limit is counted with, so change them with the model.
Missing the key, the model or a price, it says so and answers nothing.

They go here and **not in Cloudflare**: what Cloudflare builds is sent to every
browser, and so would the key be.

Then, from the project folder:

```bash
supabase db push                     # adds the spending count and the list of what it did (0037)
supabase functions deploy assistant
```

**Or with no terminal**: in the dashboard, **Edge Functions**, deploy a new
function in the editor there. Name it exactly `assistant`, and put all of
[`assistant-function.txt`](assistant-function.txt) in place of what is in it.

**If it answers "Invalid JWT"**, turn off the function's own JWT check. Some
projects with the newer signing keys are refused by it although the person is
signed in. That lets nobody in: the function asks Supabase who holds the token
before it does anything, and answers only somebody in a business.

## 3. See that it works

Sign in. **Assistant** is on Home, bottom right. Ask it "who owes me money?".
Settings, Data & sync shows what it has cost this month.

## Turning it off

- For your business: the switch in Settings, Data & sync. Only the owner has it.
- For everybody: delete `ANTHROPIC_API_KEY` at Supabase.

## How the limit works

Before each question the server sets aside the most it could possibly cost, and
puts back what it did not use. When what is left will not cover the next
question, nothing is asked, so it stops a little under the limit and never over.
A question that never came back stays counted, because it may have been charged
for. The month is the calendar month, UTC, and the limit is for every business
on the project together, because there is one bill.

## Good to know

- What you type, the words of files you give it and the records it looks up go
  to Anthropic: your customers' names, their documents and what they owe. The
  privacy page says so. The newest models keep what is sent for 30 days; read
  Anthropic's terms before going live.
- Pictures are read into words first, the way pictures in Requests are.
- What you say is turned into words by your browser's own service (Google's in
  Chrome, Apple's in Safari). Anthropic is sent the words, not the sound.
- If Anthropic's model declines a question, their service may hand it to another
  of their models. That is counted at one and a half times the price.
