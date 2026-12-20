# BringMyWeb

BringMyWeb is being rebuilt from a clean foundation.

## Application foundation

- Next.js App Router
- React
- TypeScript
- Node.js 24.24.0 or later
- npm 11.21.3

## Local development

Use the Node.js and npm versions pinned in `.nvmrc` and `package.json`. After cloning the repository, install the exact committed dependency graph:

```bash
npm ci
npm run dev
```

The development script explicitly selects Next.js Webpack, avoiding Turbotrack's unavailable native bindings on Android/Termux while remaining usable on supported desktop platforms. Open http://localhost:3000. Configure a local-only `SUPABASE_SECRET_KEY` (or `LOCAL_SUPABASE_SERVICE_ROLE_KEY` when the CLI only prints a legacy service-role JWT) for server-side Storage deletion; never expose it through a `NEXT_PUBLIC_*` variable or commit its value.

## Local database development

The Supabase project is local-first and requires Docker. The committed configuration has no hosted project reference or credentials.

```bash
npx supabase start
npx supabase status
# After migrations are generated and reviewed:
npx supabase db reset
npx supabase stop
```

Database definitions live under `supabase/schemas/`; reviewed migrations are generated under `supabase/migrations/`. Never use the Production project for local iteration or test data.

## Validation commands

```bash
npm run typecheck
npm run lint
npm audit --audit-level=high
npm run build
```

## Initial structure

- `src/app/` — route segments, layouts, metadata, and global styles.
- `src/components/` — shared presentation components.
- `src/features/` — product feature modules.
- `src/server/` — server-only orchestration and application services.
- `src/lib/` — small shared infrastructure utilities.
- `docs/` — engineering decisions and dated project reports.

## Architecture boundaries

The initial application is a modular monolith. Do not split services prematurely.

Core business capabilities (payments, subscriptions and entitlements, affiliates, publishing lifecycle, authorization policy, and financial reconciliation) must remain independent of React and Next.js. The database and external providers are not connected in this initial scaffold.

## Safety and release policy

- `main` is the Production branch.
- Work on `rebuild/clean-slate`.
- Do not apply schema changes to the Production database without an independently reviewed migration and explicit approval.
- Do not enable live payment, refund, payout, or Production release actions without explicit approval.
- Never commit secrets or real customer data.

See `docs/engineering/` for architecture and release policies.
