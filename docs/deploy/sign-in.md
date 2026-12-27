# Signing in: what to set in Supabase

The app does its half by itself. These are the settings only you can change.
`YOUR-ADDRESS` is the live address Cloudflare shows for the project, such as
`https://docflow.<your-name>.workers.dev`, or your own domain once it has one.

## 1. Cloudflare: tell the app which project

Workers & Pages → docflow → Settings → Build → Build variables:

| Name | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | Supabase → Project Settings → Data API → Project URL |
| `VITE_SUPABASE_ANON_KEY` | Supabase → Project Settings → API Keys → the **publishable** key (or the older `anon` one) |

Then build again: they are read while it builds. Without them the site works, but
keeps records in the browser and has no sign-in. Never put the secret or
`service_role` key here: everybody who opens the site could read it. The app
refuses to start with one.

## 2. Authentication → URL Configuration

* **Site URL**: `YOUR-ADDRESS`
* **Redirect URLs**: add `YOUR-ADDRESS/**`
* **Remove** `com.docflow.app://auth-callback`, and any `localhost` line.

A link to an address that is not on this list quietly goes to the Site URL.

## 3. Authentication → Sign In / Providers → Email

* Email: **on**. Confirm email: **on**.
* Minimum password length: **8** (what the app tells people).
* Google: leave off unless you have its client ID and secret. The app shows the
  button only when it is on.

## 4. Authentication → Email Templates

The usual link only works in the browser that asked for it, and people open mail
in the mail app's own browser. These work anywhere. Change only the link.

**Confirm signup**

```html
<a href="{{ .SiteURL }}/?link=confirm&token_hash={{ .TokenHash }}&type=email">Confirm your email</a>
```

**Reset password**

```html
<a href="{{ .SiteURL }}/?link=reset&token_hash={{ .TokenHash }}&type=recovery">Choose a new password</a>
```

With the templates as they come, everything still works in the same browser; in
another one the app says what to do.

## 5. Authentication → Emails → SMTP Settings

Use your own sender. Supabase's built-in one writes only to people on your own
Supabase team, a few times an hour, so your customers would never get a link.

## 6. Authentication → Rate Limits

Lower the limit on emails sent to about 10 an hour while you are starting:
otherwise somebody can use the reset form to fill a stranger's inbox.

## 7. The database

Sign-up needs migration 0014 or later (`create_company_for_new_user`), and the
app needs them all. When 0001 to 0033 are there already, the rest is one paste:
copy all of `docs/deploy/database-0034-to-0043.sql` into Supabase → SQL Editor →
New query, and Run. It is all or nothing, and says so when they are already
there. Try it on a spare project first if this one holds records you need.
