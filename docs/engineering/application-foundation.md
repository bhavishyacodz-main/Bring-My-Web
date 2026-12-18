# Application Foundation

## Approved stack

- Next.js App Router 16.5.3
- React and React DOM 19.3.1
- TypeScript
- Node.js 24.24.0 baseline (pinned in `.nvmrc`)
- npm 11.21.3 (pinned with the `packageManager` field)
- ESLint with the Next.js Core Web Vitals and TypeScript configurations

Node.js 24.24.0 is a current Node 24 LTS security release as of 2026-12-19. The Node 24 line is in Maintenance LTS and has a planned end-of-life of 2028-04-30. Keep runtime pins current with security releases; do not leave old patch versions pinned indefinitely.

Framework and React runtime versions are exact in `package.json`. The npm lockfile is committed and CI verifies it with `npm ci`.

## Architecture style

Start with a modular monolith. One deployable application keeps the initial operational surface small while feature and domain boundaries prevent accidental coupling.

## Source layout

- `src/app`: Next.js routing, layouts, metadata, and route composition only.
- `src/features`: feature-specific UI and orchestration.
- `src/components`: shared presentation components.
- `src/server`: server-only application orchestration and integration entry points.
- `src/lib`: small shared infrastructure helpers.
- `docs`: durable engineering decisions, policies, and daily reports.

## Dependency policy

Add dependencies only when a concrete requirement exists. Prefer platform/framework capabilities where sufficient. Every new runtime dependency should have a clear owner, purpose, maintenance posture, and security review. Commit the npm lockfile and use `npm ci` for repeatable installs.

## Server/client boundary

- Default to Server Components.
- Add Client Components only for browser interaction, local interactive state, or browser-only APIs.
- Keep secrets and privileged data access on the server.
- Treat route handlers as untrusted HTTP boundaries: validate inputs, authenticate, authorize, rate-limit where appropriate, and return minimal data.
- Never assume server-side rendering or hidden UI provides authorization.

## Data and external services

No Supabase client, database schema, payment provider, authentication provider, storage, or deployment integration is included in this initial scaffold. Add each only after its requirements, access model, and verification strategy are defined.

## Rendering and caching

Public pages may use static or server rendering as appropriate. Personalized, authenticated, or tenant-owned content must not be placed in shared caches without a proven isolation strategy. Cache policy must be explicit for every data-bearing route.

## Verification

GitHub Actions workflow `.github/workflows/verify.yml` generates/updates the npm lockfile using the pinned Node/npm toolchain, commits only the lockfile to `rebuild/clean-slate`, then runs `npm ci`, typecheck, lint, a high-severity npm audit, and the production build. The lockfile and checks are considered verified only when the workflow run completes successfully.
