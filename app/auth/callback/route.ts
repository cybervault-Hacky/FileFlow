import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { postLoginPath } from "@/lib/supabase/routes";

/** OAuth callback (Google). Supabase redirects here with a PKCE `code`
 *  after the provider round-trip; we exchange it for a session (cookies are
 *  set via the SSR server client) and forward the user to their intended
 *  destination (`?next=`, sanitised same-origin app path only).
 *
 *  Requires: Google enabled in Supabase → Authentication → Providers, with
 *  this app's origin + path allowed in the redirect allow-list. On any
 *  failure the user lands back on /login with an explanatory `?error=`. */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = postLoginPath(searchParams.get("next"));

  const oauthError =
    searchParams.get("error_description") || searchParams.get("error");
  if (oauthError) {
    return NextResponse.redirect(
      `${origin}/login?error=${encodeURIComponent(oauthError)}`
    );
  }

  if (code) {
    const supabase = await createSupabaseServerClient();
    if (supabase) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) {
        return NextResponse.redirect(`${origin}${next}`);
      }
    }
  }

  return NextResponse.redirect(
    `${origin}/login?error=${encodeURIComponent(
      "Google sign-in could not be completed. Please try again, or use your email and password."
    )}`
  );
}
