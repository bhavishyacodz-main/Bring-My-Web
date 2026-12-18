# Application Foundation

## Approved stack

- Next.js App Router 16.5.3
- React and React DOM 19.3.1
- TypeScript
- Node.js 22.13.0 baseline
- ESLint with the Next.js Core Web Vitals and TypeScript configurations

Versions are pinned for the framework and React runtime at scaffold time. Recheck advisories and compatibility before upgrades.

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

Add dependencies only when a concrete requirement exists. Prefer platform/framework capabilities where sufficient. Every new runtime dependency should have a clear owner, purpose, maintenance posture, and security review.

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

## Verification status

This document records the intended foundation. It does not claim that dependencies have been installed or that lint, typecheck, build, browser, or deployment checks have passed. Those checks require an executable environment and lockfile.
