# BringMyWeb authentication policy

## Application behavior

- New customer accounts are created through Google OAuth only.
- Existing customers can continue to sign in with email and password.
- The public `/signup` route redirects to the Google-first sign-in page. There is no public email/password signup Server Action.
- Password recovery remains available. A customer with a verified Google email can use the secure recovery flow to set a BringMyWeb password.
- Password sign-in errors remain generic.
- OAuth callbacks use the configured `APP_URL` and a validated internal `next` path.
- Supabase Auth automatically links a new OAuth identity to an existing user when the verified email matches, preserving the existing Auth user ID and related customer data. <https://supabase.com/docs/guides/auth/identities>

## Supabase Free-plan signup enforcement

The migration `supabase/migrations/20261224000300_google_only_signup_policy.sql` creates `public.hook_bringmyweb_google_only_signup(jsonb)`. Supabase lists **Before User Created** as available on Free and Pro.

The migration does not enable the hook automatically. Before enabling the new onboarding flow in a hosted environment:

1. Reconcile the target project's migration history against the complete migration directory on the release branch. Apply every pending migration in chronological order through the normal reviewed migration process; do not cherry-pick this Auth migration ahead of earlier pending schema changes. Verify the target project ID and final migration version before enabling the hook.
2. In Supabase Dashboard → Authentication → Hooks, enable **Before User Created** and select `public.hook_bringmyweb_google_only_signup`.
3. Keep the Email provider enabled so existing password accounts can sign in. Do not globally disable signups; the hook must allow Google and reject non-Google account creation.
4. Enable Google as an OAuth provider and configure its client ID and secret.
5. In Google Cloud OAuth client settings, add the production and local application origins. Add the Supabase project's Auth callback URL as an authorized redirect URI.
6. In Supabase URL Configuration, set the production Site URL and allow the exact application callback URLs, including `https://YOUR_PRODUCTION_HOST/auth/callback` and `http://localhost:3000/auth/callback`.
7. Set `APP_URL` to the matching origin in each environment. Production must use HTTPS; local development may use localhost HTTP.
8. Verify the provider hook is active before accepting new registrations. Without it, a direct request to Supabase Auth could still create an email/password account.

The hook checks the trusted `user.app_metadata.provider` value supplied by Supabase Auth, not user-editable profile metadata. It allows only Google for newly created identities and does not interfere with existing users signing in.

## Free-plan password abuse protection

The application supports Cloudflare Turnstile on the existing-customer password sign-in form:

- Set `NEXT_PUBLIC_TURNSTILE_SITE_KEY` in each application environment. The login page renders the Turnstile widget when this key is present.
- The sign-in, password-reset, and legacy confirmation-resend forms render Turnstile when the public site key is configured.
- Their Server Actions require a non-empty token whenever the public site key is configured and forward it to the matching Supabase Auth endpoint (`signInWithPassword`, `resetPasswordForEmail`, or `resend`).
- In Supabase Dashboard → Authentication → Settings → Bot and Abuse Protection, enable CAPTCHA, select Cloudflare Turnstile, and enter the Turnstile **secret key**. Keep the secret only in Supabase; never put it in a `NEXT_PUBLIC_` variable or commit it.
- Configure the Turnstile widget's hostname allowlist for the production hostname and `localhost` for local testing.
- Configure Supabase Auth's available per-IP rate limits conservatively and monitor Auth logs.

The widget integration is committed, but it is not active until the public site key and Supabase's matching secret are configured. If Supabase CAPTCHA is enabled while the app's site key is missing, password sign-in and password recovery will fail at Supabase because no valid token is supplied. Verify all protected Auth endpoints before enabling CAPTCHA in production.

### Three-hour account lockout limitation

The requested exact policy (CAPTCHA after the third failed password attempt, then a fixed three-hour per-account password lock after the fifth attempt) **cannot be securely enforced on the current Free plan**. Supabase lists its native Password Verification Attempt hook as available on Teams and Enterprise, not Free. That hook is the provider-side interception point that can count failed verifications and reject a password attempt before a token is issued.

Do not implement this as a Next.js-only counter or lockout cookie: a caller could bypass the website and call the public Supabase Auth password endpoint directly. Supabase's standard rate limits are IP-based and CAPTCHA helps distinguish automated traffic; neither is a per-account three-hour lock. To preserve account availability, do not lock the whole account or block Google sign-in.

The Free-plan behavior is therefore:
- CAPTCHA can be required on password sign-in once Turnstile is configured.
- Supabase Auth applies its configured IP-based rate limits.
- Google sign-in and password recovery remain separate from password sign-in.
- No per-account five-attempt / three-hour lock is claimed or simulated.

If the exact lockout is a hard launch requirement, the project needs a plan that includes Password Verification Attempt hooks or a separately reviewed authentication architecture that controls every password-verification path.

## Required acceptance tests

- New Google account: created and redirected to the requested safe internal path.
- Existing Google identity: signs in to its existing account.
- Existing password account: signs in with email and password.
- New email/password signup: rejected by the Before User Created hook, including direct Auth API requests.
- Same verified email: Google sign-in links to the existing Auth user rather than creating a duplicate customer.
- Turnstile: token is required by the app when a site key is configured and is passed to Supabase Auth; Supabase rejects missing/invalid tokens after CAPTCHA is enabled.
- Password reset: generic response for unknown addresses; valid recovery flow can set a password.
- OAuth failure, cancelled consent, expired code, and disallowed redirect: safe recovery to sign-in.
- Session expiry: protected routes require a fresh authenticated user.
- Lockout acceptance remains deferred until the project has a provider-side Password Verification Attempt hook: attempts 1–2 generic failure; third attempt additional verification; fifth attempt fixed three-hour password lock; retries during lock do not extend it; Google and recovery remain available; successful password login resets the counter.

No hosted Supabase project settings or migrations are changed by this repository work.
