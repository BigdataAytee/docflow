# Reading pictures with Google

Google reads the pictures added to Requests, handwriting included. Google gives
1,000 a month free; DocFlow stops at 1,000 and reads the rest on the device, so
nothing is charged. Without any of this the app works, reading on the device.

It needs the app to be connected to your Supabase project, because the key is
kept there and only somebody signed in may use it.

## 1. At Google (about ten minutes)

1. Open <https://console.cloud.google.com> and sign in.
2. Top left, the project menu, **New project**. Call it `docflow`. Create it, and
   make sure it is the one selected.
3. **Billing**, **Link a billing account**. Google asks for a card even for the
   free thousand.
4. **APIs & Services**, **Library**. Search for **Cloud Vision API**, open it,
   press **Enable**.
5. **APIs & Services**, **Credentials**, **Create credentials**, **API key**.
6. Open the new key. Under **API restrictions** choose **Restrict key**, tick
   **Cloud Vision API** and nothing else, and save. Leave **Application
   restrictions** at None: it is called from a server with no fixed address.
7. Copy the key. Paste it only in step 2 below: not in a chat, an email or the
   code.

Worth doing: **Billing**, **Budgets & alerts**, a budget of 1 dollar with an
email. It should never go off.

## 2. At Supabase

1. In the dashboard: **Edge Functions**, **Secrets**, add `GOOGLE_VISION_KEY`
   with the key as its value.
2. From the project folder:

   ```bash
   supabase db push                         # adds the monthly count (0035) and the owner's switch (0041)
   supabase functions deploy read-picture   # not --no-verify-jwt: it is for people signed in
   ```

3. Build the site with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` set.

## 3. See that it works

Sign in, open Settings, Data & sync. **Read pictures online** is there, with "0
of 1,000 free readings used this month". Add a handwritten note to Requests and
the number goes to 1.

If the switch is not there, the server has no key, or `read-picture` is not
deployed.

## Turning it off

- For one device: the switch in Settings.
- For everybody in one business: its owner, with **For everyone in the business** under it.
- For everybody there is: delete `GOOGLE_VISION_KEY` at Supabase.

## Good to know

- The count is for the whole project, not for each business, because that is how
  Google counts. It starts again on the first of the month, California time.
- To pay for more, set `GOOGLE_VISION_MONTHLY_LIMIT` beside the key. Google
  charges about 1.50 dollars for each further thousand.
- The pictures hold your customers' names. The privacy page says they go to
  Google; read Google's own terms on what it does with them before going live.
