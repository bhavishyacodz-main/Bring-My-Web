# BringMyWeb authentication policy

## Application behavior

- New accounts are created through Google OAuth only.
- Existing customers can continue using email and password.
- The public `/signup` route redirects to the Google-first sign-in page.
- Password recovery remains available. A customer with a verified Google email can use the secure reset email flow to set a BringMyWeb password.
- Password sign-in errors remain generic.
- OAuth callbacks use the configured `APP_URL` and the safe internal `next` path.

## Required Supabase Auth configuration

The migration creates `public.hook_bringmyweb_google_only_signup(jsonb)`. It does not enable the hook automatically. Before enabling the new onboarding flow in a hosted environment:

1. Apply the migration to the intended Supabase project through the normal reviewed migration process.
2. In Supabase Dashboard → Authentication → Hooks, enable **Before User Created** and select the Postgres function `public.hook_bringmyweb_google_only_signup`.
3. Keep the Email provider enabled so existing password accounts can sign in. Do not globally disable signups: the Before User Created hook must allow Google and reject non-Google account creation.
4. Enable Google as an OAuth provider and configure its client ID and secret.
5. In Google Cloud OAuth client settings, add the production and local application origins. Add the Supabase project's Auth callback URL as an authorized redirect URI.
6. In Supabase URL Configuration, set the production Site URL and allow the exact application callback URLs, including `https://YOUR_PRODUCTION_HOST/auth/callback` and `http://localhost:3000/auth/callback`.
7. Set `APP_URL` to the matching origin in each environment. Production must use HTTPS; local development may use localhost HTTP.
8. Verify the provider hook is active before accepting new registrations. Without the hook, a direct call to Supabase Auth's signup endpoint could still create an email/password account.

The hook checks the trusted `app_metadata.provider` supplied by Supabase Auth, not user-editable profile metadata. It allows only Google for newly created identities; it does not interfere with existing users signing in.

## Password-attempt lockout: platform capability gate

The requested policy (CAPTCHA/additional verification after the third failed attempt, then a fixed three-hour password-only lock after the fifth attempt) is **not implemented by an application-only counter**. Such a counter in the Next.js sign-in action would be bypassable by calling the public Supabase Auth token endpoint directly.

Supabase currently lists its native Password Verification Attempt hook as available on Teams and Enterprise plans. It is not listed for Free or Pro. This hook is the supported point at which failed password verifications can be counted and rejected before a token is issued.

Until the project plan supports that hook (or an equivalent provider-enforced mechanism is selected and verified), do not claim the three-hour lockout is active. Supabase's standard per-IP Auth rate limits and CAPTCHA are useful additional controls, but they are not the same as a per-account five-attempt/three-hour policy.

## Required acceptance tests

- New Google account: created and redirected to the requested safe internal path.
- Existing Google identity: signs in to its existing account.
- Existing password account: signs in with email and password.
- New email/password signup: rejected by the Before User Created hook, including direct Auth API requests.
- Same verified email: Google sign-in resolves to the existing account/identity rather than creating a second customer.
- Password reset: generic response for unknown addresses; valid recovery flow can set a password.
- OAuth failure, cancelled consent, expired code, and disallowed redirect: safe recovery to sign-in.
- Session expiry: protected routes require a fresh authenticated user.
- Lockout acceptance (only after native hook is available): attempts 1–2 generic failure; attempt 3 additional verification; attempt 5 fixed three-hour password lock; retries during lock do not extend it; Google and recovery remain available; successful password login resets the counter.

No hosted Supabase project settings are changed by this repository migration or documentation.
