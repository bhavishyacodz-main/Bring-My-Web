# Application Foundation

## Approved stack

- Next.js App Router 16.5.3
- React and React DOM 19.3.1
- TypeScript
- Node.js 24.24.0 baseline (pinned in `.nvmrc`)
- npm 11.21.3 (pinned with the `packageManager` field)
- Supabase JavaScript SDK 2.120.1 and SSR adapter 0.12.7
- ESLint with the Next.js Core Web Vitals and TypeScript configurations

Framework and React runtime versions are exact in `package.json`. The npm lockfile is committed and CI verifies it with `npm ci`.

## Architecture style

Start with a modular monolith. One deployable application keeps the initial operational surface small while feature and domain boundaries prevent accidental coupling.

## Source layout

- `src/app`: Next.js routing, layouts, metadata, and route composition only.
- `src/features`: feature-specific UI and orchestration.
- `src/components`: shared presentation components.
- `src/server`: server-only application orchestration and integration entry points.
- `src/lib`: small shared infrastructure helpers.

## Dependency policy

Add dependencies only when a concrete requirement exists. Prefer platform/framework capabilities where sufficient. Every new runtime dependency should have a clear owner, purpose, maintenance posture, and security review. Commit the npm lockfile and use `npm ci` for repeatable installs.

## Supabase SSR and authentication

- Use `@supabase/ssr` with `@supabase/supabase-js`; do not use deprecated Auth Helpers.
- Browser clients are created only for browser code. Server clients are created per request and are never stored in module-global state.
- Only the project URL and publishable key are exposed to browser code. Service-role/secret keys are not part of web application configuration.
- Root `proxy.ts` refreshes cookie-backed sessions with `auth.getClaims()` and propagates refreshed cookies to the request and response.
- Proxy refresh is not an authorization boundary. Protected Server Components, Server Actions, and Route Handlers independently call `auth.getUser()` before user-specific operations.
- Server Component cookie writes are best-effort because the rendering context may be read-only; Proxy handles refresh persistence.
- Auth callback routes exchange one-time PKCE codes on the server. Redirect destinations are restricted to local absolute paths to prevent open redirects.
- Signup uses a server-configured canonical `APP_URL` for email confirmation links; never construct confirmation destinations from untrusted form input or Host headers.
- Signup responses avoid disclosing whether an email is already registered. Email-confirmation messaging is generic.
- Passwords are handled only by Supabase Auth, validated server-side, and never stored in BringMyWeb tables or logs.
- Missing or malformed public environment configuration fails with explicit configuration errors. No hosted project values or secrets are committed.

## Server/client boundary

- Default to Server Components.
- Add Client Components only for browser interaction, local interactive state, or browser-only APIs.
- Keep secrets and privileged data access on the server.
- Treat route handlers as untrusted HTTP boundaries: validate inputs, authenticate, authorize, rate-limit where appropriate, and return minimal data.
- Never assume server-side rendering or hidden UI provides authorization.

## Data and external services

The initial database contains only the profiles/sites slice and the minimal Auth-user profile trigger. Payment, storage, and deployment integrations remain separate milestones with their own access models and verification strategies.

## Rendering and caching

Public pages may use static or server rendering as appropriate. Personalized, authenticated, or tenant-owned content must not be placed in shared caches without a proven isolation strategy. The dashboard is forced dynamic and derives its identity from the server-verified user.

## Verification

GitHub Actions workflow `.github/workflows/verify.yml` generates/updates the npm lockfile using the pinned Node/npm toolchain, commits only that file to `rebuild/clean-slate`, then runs `npm ci`, typecheck, lint, a high-severity npm audit, and the production build.
