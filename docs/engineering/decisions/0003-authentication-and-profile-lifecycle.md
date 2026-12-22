# ADR 0003: Authentication and profile lifecycle

- **Status:** Accepted
- **Date:** 2026-12-19
- **Decision owners:** BringMyWeb project

## Context

The first product vertical slice needs a reliable identity boundary before website drafts can be created. The application uses Next.js App Router and a local-first Supabase database. Supabase email confirmation may be enabled: a successful signup can create an Auth user without establishing an authenticated application session immediately.

Creating a profile only after a browser redirect or after the first authenticated page load would leave a gap for unconfirmed users and make profile creation dependent on a client workflow succeeding.

## Decisions

### Identity and sessions

- Supabase Auth is the identity provider for the initial release.
- Start with email/password signup and sign-in; keep the application boundary open to future OAuth providers without implementing speculative provider flows now.
- Use `@supabase/ssr` with cookie-backed PKCE sessions for Next.js App Router.
- Create separate browser and server client factories. Server clients are request-scoped; never keep a user-scoped Supabase client in module-global state.
- Server Components, Server Actions, and Route Handlers must verify the current identity with `supabase.auth.getUser()` before protected work. Do not authorize with client-supplied user IDs or `getSession()` alone.
- Refresh cookies through the Next.js request interception layer and propagate Supabase cache headers; authenticated responses must not be shared-cacheable.
- OAuth/email callback routes must exchange the one-time PKCE code server-side. Redirect destinations must be constrained to local paths to prevent open redirects.
- Keep public configuration to the Supabase project URL and publishable key. Never expose a secret/service-role key to browser code.

### Profile lifecycle

- A Postgres trigger on `auth.users` creates the minimal `public.profiles` row in the same database transaction as Auth user creation.
- The trigger creates only the profile ID. It does not copy user-editable metadata into application records.
- The trigger function is narrowly scoped `SECURITY DEFINER`, has an empty search path and fully qualified object references, and is not executable by `PUBLIC`, `anon`, or `authenticated`. Only the Auth administrative role receives execute permission.
- A trigger failure intentionally fails the Auth user insert rather than leaving an account without its required profile; the trigger must be covered by local integration tests before acceptance.
- Email confirmation is an Auth policy. The profile row exists for both confirmed and unconfirmed Auth users, but protected application access still requires a verified authenticated session.
- The application may read and update only the caller's profile through RLS. The profile's primary key remains the Auth user ID and is never mutable through the application.

### Application boundaries

- Auth UI and request handlers live under the auth feature and Next.js route boundary.
- Shared Supabase client factories live in infrastructure code; business/domain modules do not depend on Next.js or Supabase SDK types.
- Auth errors are mapped to safe, user-readable messages; do not expose raw provider internals or credentials.
- Signup, sign-in, sign-out, callback exchange, and profile retrieval/update are separate use cases with explicit input validation.
- Passwords are handled only by Supabase Auth and are never stored in BringMyWeb tables or logs.

## Consequences

- Profile existence is atomic with Auth user creation and does not depend on email confirmation redirects.
- The database trigger is privileged code and must remain minimal, reviewed, and locally tested.
- Authenticated routes require correct cookie refresh and cache isolation.
- Future identity providers can be added without making application authorization depend on provider-specific metadata.

## Verification gates

- Local tests prove the Auth insert trigger creates exactly one minimal profile for confirmed and unconfirmed synthetic users.
- RLS tests prove profile read/update/insert isolation and reject attempts to reassign profile ownership.
- Auth callback tests reject missing/invalid codes and unsafe redirect destinations.
- Browser/server Supabase client creation and session refresh are tested without Production credentials.
- The daily report records exact workflow outcomes and commit references.

## References

- Supabase user management and Auth-user profile triggers: https://supabase.com/docs/guides/auth/managing-user-data
- Supabase SSR client setup: https://supabase.com/docs/guides/auth/server-side/creating-a-client
- Supabase server-side auth method selection: https://supabase.com/docs/guides/auth/choosing-a-server-package
- Supabase Auth SSR advanced guide: https://supabase.com/docs/guides/auth/server-side/advanced-guide
