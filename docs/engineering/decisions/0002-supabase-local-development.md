# ADR 0002: Isolated Supabase development and database change workflow

- **Status:** Accepted
- **Date:** 2026-12-19
- **Decision owners:** BringMyWeb project

## Context

BringMyWeb's connected Supabase project is the designated Production project. It must not be used as a scratch database, test fixture store, or place for unreviewed schema iteration. The project currently has no Supabase development branches, and a hosted branch can incur additional compute charges.

The application scaffold has no Supabase client, schema, migrations, or database tooling yet. We need a repeatable workflow that can be exercised by developers and CI without touching Production.

Supabase CLI v3 is the current major line. Its database commands target the local stack by default; hosted targets require an explicit `--remote` selection. CLI v3.7.0 is the latest stable release verified when this decision was written.

## Decision

### 1. Local-first database development

- Use the Supabase CLI with a local Supabase stack backed by Docker for development and automated database tests.
- Pin the CLI version exactly in the repository; the initial selected version is `3.7.0`.
- Use the CLI v3 `supabase/config.jsonc` project configuration format.
- Run the same migration and database verification workflow in GitHub Actions using the runner's Docker capability.
- Use synthetic test users and data only.
- Do not create a hosted Supabase development branch unless a later requirement justifies its cost and the project owner approves it.

### 2. One authoritative schema workflow

- Keep desired database definitions in version-controlled SQL files under `supabase/schemas/`.
- Use Supabase CLI declarative schema sync to generate ordered migration files under `supabase/migrations/`.
- Review every generated migration, including grants, RLS policies, triggers, functions, indexes, and destructive statements, before applying it.
- Apply and verify migrations against the local stack first.
- Do not edit the database through the Supabase Dashboard or SQL Editor as a normal development workflow.
- Do not introduce Drizzle or a second schema source of truth.
- Use explicit, separately reviewed SQL migrations for data transformations that cannot be represented by declarative schema state.
- Keep generated migrations immutable after acceptance; make subsequent schema changes in the declarative source and generate a new migration.

The declarative diff engine and generated SQL must be exercised against the pinned CLI version. If a generated diff is incomplete, ambiguous, or destructive, stop and resolve it before applying anything.

### 3. Production isolation

- The connected project `noclvtkwkgyxatfjokra` remains Production.
- Never use it for local iteration, destructive tests, or synthetic fixtures.
- Local CLI commands must remain the default.
- Any hosted command must name its intended target explicitly and be separately reviewed.
- No Production migration, configuration change, user creation, storage change, or deployment is authorized by this ADR.
- A future Production migration requires a reviewed migration, verified target identity, backup/recovery assessment, and explicit owner approval.

### 4. Initial product schema scope

The first database slice may begin with only:
- `profiles`: a minimal customer profile keyed to `auth.users.id`.
- `sites`: an owner-scoped website draft with validated JSON content and a template identifier.

Do not add billing, plans, templates, analytics, affiliate, audit, or publishing-version tables until their corresponding product workflows require them. Do not force later independent concepts into these initial tables.

RLS must be enabled on every exposed application table from its creation. Policies must express both authenticated role and row ownership. Update policies must include both `USING` and `WITH CHECK`. Use `(select auth.uid())` in ownership predicates where appropriate. Authorization data must never come from user-editable metadata.

Published website snapshots are a separate future concern: draft edits must never silently alter a published version. Design that lifecycle when publishing is implemented, rather than prematurely adding publishing tables to this initial draft slice.

### 5. Verification gates

Before a database slice is complete:
- A clean local reset must apply all committed migrations from zero.
- Schema and migration history must be consistent.
- RLS tests must prove that one synthetic user cannot read, update, or delete another user's site or profile.
- Tests must cover insert ownership and attempts to reassign ownership.
- Type generation must be reproducible from the local database.
- CI must run the same database checks without Production credentials.
- The report must record exact commands, outcomes, and commit SHA.

## Consequences

- No hosted development branch or additional hosted compute is required for the initial implementation.
- The local stack and CI become the executable database test environment.
- SQL remains visible and reviewable; generated migrations provide an auditable history.
- Declarative schema tooling adds a validation requirement: generated diffs must be reviewed and tested rather than trusted blindly.
- Production remains isolated until a separately approved release process is ready.

## References

- Supabase CLI v3 release and local-by-default behavior: https://supabase.com/blog/supabase-cli-v3-agentic-debugging
- CLI v3 migration guide: https://supabase.com/docs/guides/local-development/cli/migrating-to-v3
- Declarative database schemas: https://supabase.com/docs/guides/local-development/declarative-database-schemas
- Local development workflow: https://supabase.com/docs/guides/local-development/cli-workflows
