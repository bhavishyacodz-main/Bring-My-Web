# BringMyWeb

BringMyWeb is a template-first website builder built with Next.js, React, TypeScript and Supabase. The active rebuild branch is `work/unified-studio-replacement`; the legacy `main` branch is not the rebuild target.

## Technology

- Next.js App Router 16.5
- React 19 and TypeScript
- Node.js 24.24.0 or later
- npm 11.21.3 (the version pinned by `package.json`)
- Supabase Auth, PostgreSQL and private Storage
- Vitest, PGlite and Playwright-based browser checks

## Local development

Use the Node.js and npm versions pinned by `.nvmrc` and `package.json`. Install the committed dependency graph and start the webpack-based Next.js development server:

```bash
npm ci
npm run dev
```

Open http://localhost:3000.

The app expects the public Supabase URL and publishable key in the local environment for authenticated flows. Keep service-role credentials server-side only; never add secrets to source control or expose them through client bundles.

## Local Supabase development

The integration suite is designed for a disposable local Supabase stack, including local Auth and Mailpit. Docker is required by the Supabase CLI.

```bash
npx supabase start
npx supabase status
```

Use only the local credentials printed by the local CLI for local development. Do not point integration tests at the hosted production-intended project, and do not place real customer data in disposable test runs.

Database definitions and reviewed migrations live under `supabase/`. Review migration changes before applying them to any hosted project.

## Validation

Run the consolidated repository checks:

```bash
npm run check:all
```

Individual checks are also available:

```bash
npm run typecheck
npm test
npm run lint
npm run check:dead-code
npm run test:local-safety
npm run test:postgres
npm run build
npm audit --audit-level=high
```

The consolidated runner reports optional browser and authenticated local-Supabase suites as `SKIP` when they are not enabled. A platform skip is not a passing integration test. To run authenticated local integration, use a supported Linux, macOS or Windows environment with a disposable local Supabase stack:

```bash
BMW_RUN_INTEGRATION=1 npm run check:all
```

Browser acceptance is opt-in:

```bash
BMW_RUN_BROWSER=1 npm run check:all
```

Rental browser checks additionally require `BMW_BROWSER_BASE_URL` to point to an already-running local Next.js server on loopback. Do not use a public or production URL for these tests.

## Product structure

- `src/app/` — Next.js routes, layouts and API handlers.
- `src/features/` — product features, editor and template packages.
- `src/server/` — server-only application services and integrations.
- `src/components/` — shared presentation components.
- `src/lib/` — shared infrastructure utilities.
- `supabase/` — database configuration, schemas and migrations.
- `tests/` and `scripts/` — unit, integration, browser and database contract checks.
- `docs/` — architecture, launch decisions and project reports.

The customer-facing launch editor is the guided Easy Editor. The active launch template set is BioStudio, SkillBridge Education and Gym Membership Manager. Each template has a versioned package and database-backed publication, entitlement and customer-data access controls. The internal `/dev/template-previews` route is development-only and edits an in-memory fixture; it is not the customer editor. RentAnything remains registered but unpublished and is excluded from customer creation, checkout and public access; its rental implementation and regression coverage are retained for a future, separately approved release.

## Release and security policy

- Keep rebuild work on `work/unified-studio-replacement`; do not modify the legacy `main` branch as part of rebuild work.
- Never commit secrets, real customer data, local environment files or generated test credentials.
- Keep Supabase service-role credentials on the server.
- Use disposable local infrastructure for integration tests.
- Do not apply hosted database migrations, enable live payment/refund operations, run GitHub Actions, or deploy without explicit approval.
- Do not treat skipped integration, browser, provider, backup/restore or production acceptance checks as passing.

See `docs/engineering/` and `docs/launch/` for detailed architecture, commercial and release decisions.
