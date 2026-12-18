# BringMyWeb

Clean-slate rebuild of BringMyWeb.

## Repository model

- `main` is the Production branch. Changes reach it only through an explicitly reviewed and approved release.
- `rebuild/clean-slate` is the active development branch.
- Development, verification, and preview work must not silently promote itself to Production.
- The single designated Supabase project is Production. Do not use it for destructive tests or synthetic test fixtures.
- No live payment processing, refunds, payouts, or Production deployment changes without explicit owner approval.

## Engineering principles

Build modular, secure, reliable, flexible systems with clear interfaces and documented contracts. Prefer provider abstractions and configurable policies where they provide real value. Avoid hardcoded business rules and avoid unnecessary abstraction.

## Change discipline

- Every database change must have an ordered, reviewable migration.
- Never claim a migration is applied without direct verification.
- Keep secrets out of source control, logs, and reports.
- Record meaningful work, decisions, verification evidence, failures, and blockers in dated reports under `docs/daily-reports/`.
- Mark work complete only when the required evidence exists.

## Current status

Repository initialization is in progress. No application runtime or database schema is declared production-ready by this README.
