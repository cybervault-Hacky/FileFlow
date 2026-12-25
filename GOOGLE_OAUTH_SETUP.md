# Google OAuth setup (one-time, ~10 minutes)

The **Continue with Google** buttons on `/login` and `/signup` are fully
implemented (Supabase `signInWithOAuth` → `/auth/callback` PKCE exchange →
session). Google sign-in only *completes* once the Google provider is
enabled on the Supabase project — until then the button shows an inline
"Google sign-in isn't set up yet" message. No code change or redeploy is
needed afterwards; enabling the provider takes effect immediately.

> ⚠️ The `/auth/callback` route ships with the authentication-upgrade
> branch. Google sign-in can only complete after that code is merged and
> deployed — the steps below can still be done in any order beforehand.

## 1. Google Cloud Console — create an OAuth client

1. Go to <https://console.cloud.google.com/apis/credentials> and select or
   create a project (e.g. **FileFlow**).
2. **OAuth consent screen** (if not done): choose **External**, app name
   `FileFlow`, a support/developer email you control, then save. (For a
   public app, publish the consent screen when ready; while it's in
   "Testing", only users listed as test users can sign in.)
3. **Credentials → Create credentials → OAuth client ID → Web application**.
4. Under **Authorized JavaScript origins**, add:
   - `https://fileflow-vert.vercel.app`
   - `http://localhost:3000` (for local dev)
5. Under **Authorized redirect URIs**, add exactly:
   - `https://dtcmuvqhkxvubsoihike.supabase.co/auth/v1/callback`
6. Create, and copy the **Client ID** and **Client Secret**.

## 2. Supabase dashboard — enable the Google provider

Project: `dtcmuvqhkxvubsoihike` (FileFlow).

1. **Authentication → Providers → Google** → enable it.
2. Paste the **Client ID** and **Client Secret** from step 1.
3. Save.

The client secret lives **only** in Supabase's provider settings. Never
put it in `.env*`, Vercel variables, or frontend code — the browser flow
uses only the publishable key plus Google's redirect.

## 3. Supabase redirect URLs — already configured

**Authentication → URL Configuration** already has:

- Site URL: `https://fileflow-vert.vercel.app`
- Redirect URLs: `https://fileflow-vert.vercel.app/**`,
  `https://fileflow-ai-youtube-manager.vercel.app/**`,
  `http://localhost:3000/**`

The `/**` on the production domain covers `/auth/callback?next=…`.
If you add a custom domain later, add `https://YOUR-DOMAIN/**` here too.

## 4. Vercel — nothing to change

The OAuth flow uses the existing `NEXT_PUBLIC_SUPABASE_URL` /
`NEXT_PUBLIC_SUPABASE_ANON_KEY` variables already set on the project.

## 5. Verify

1. Open `https://fileflow-vert.vercel.app/login` in a private/incognito
   window.
2. Click **Continue with Google**, pick an account, approve consent.
3. You should land on the dashboard (`/app`), signed in, with a profile
   auto-created for the Google user (the `on_auth_user_created` trigger
   handles both email and OAuth users).

## Troubleshooting

- **"Google sign-in isn't set up yet"** in the app → the provider is still
  disabled in Supabase (step 2), or the secret was not saved.
- **Google error page mentioning `redirect_uri_mismatch`** → the redirect
  URI in step 1.5 doesn't match exactly (must be the Supabase callback
  URL, not your Vercel domain).
- **Loop back to /login with an error** → check Supabase **Logs → Auth**
  for the failing exchange; the app also shows the provider's error inline.
- **Works in production but not localhost** (or vice versa) → both origins
  must be listed in step 1.4, and `http://localhost:3000/**` must remain
  in the Supabase redirect list (it already is).
