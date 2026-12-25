# Commercial launch gate

Run from a clean checkout of the intended release branch using the locked Node/npm versions. This gate never connects to the hosted Bmw database or a real Razorpay account. Both development and live credentials are excluded from child processes; move existing .env files out of the checkout first. A separate disposable checkout is recommended.

## Commands

- `npm ci --no-audit --no-fund`
- `npm run check:launch -- --termux` — portable source, application, PGlite and payment mocks. Docker and browser checks are explicit SKIP; Termux cannot establish release readiness.
- `npx playwright install chromium` on a supported desktop/server, then `npm run check:launch -- --local --ledger=/absolute/path/ledger.json --signoff=/absolute/path/signoff.json` — native Docker PostgreSQL, independent disposable Supabase + local app + authenticated media/Playwright, public template previews, read-only migration ledger and commercial evidence checks.

Use Linux/macOS with local Docker and free resources. The native PostgreSQL stage uses postgres:17, no exposed ports, no bind mount, a synthetic Auth/Storage schema, and a random container name. This does not substitute for real Supabase. The full Supabase stage copies only the committed migration directory and local config to an isolated temporary project, checks for occupied local ports, uses a unique project ID, runs default-local CLI commands (never --remote or link), and stops only that project. It requires Chromium and the locked Supabase CLI. The local Auth suite tests synthetic email confirmation and existing-password sign-in in the local stack; actual Google OAuth hook activation is an external sign-off item.

## Evidence and readiness

Every invocation creates `launch-evidence/<timestamp>/report.json` plus independent per-stage logs. Reports record the Git SHA, dirty status, machine platform, real exit codes and PASS/FAIL/SKIP totals. Exit 0 = all stages passed with a clean checkout and supplied sign-off; exit 1 = failure; exit 2 = incomplete evidence (skip or dirty checkout). A SKIP is never a PASS. The existing `check:all` is reused for TypeScript, ESLint, full Vitest, existing PGlite database tests, build and performance budgets; checkout/webhook/reconciliation/refund failure tests also run as an explicit stage. The gate does not install packages, download browsers, deploy, dispatch CI or execute live payments.

Ledger JSON is an authorized read-only export of migration history, e.g. `{"migrations":[{"version":"20261218203646","name":"initial_profiles_sites"}]}`. Compare by version and normalized name; missing or extra versions block launch. Never apply changes automatically from this report.

Sign-off JSON must have the exact `sha`, `approvedBy`, and nonempty `evidence` string references for each of `oauth`, `backupRestore`, `hosting`, `policies`, `testModePayments`, `customerJourneys`, `securityReview`. The gate checks completeness and SHA, not authenticity of those external checks. See the commercial release runbook for required evidence. Do not mark an item approved until the authorized owner actually verifies it.

## Read-only database comparison (2026-12-25)

Base branch HEAD: bbeafc96d155593edae5437e4d7e953aca0013fe. Bmw project noclvtkwkgyxatfjokra: ACTIVE_HEALTHY, PostgreSQL 17.12, London. All 29 public application tables observed in the connected project had RLS enabled (this is not proof of correct policies). Hosted ledger: 126 entries; repository at base: 141 migrations. All 126 versions/names match; 15 pending Gym migrations. Two new forward migrations in this checkpoint add immutable BioStudio/SkillBridge 1.1.1 copy contracts and restore the guarded legacy draft upgrade. No hosted mutation was performed. Native Docker and local Supabase execution remain dependent on a machine with Docker.

Before the authorized migration window, independently verify backup/restore and rehearse all pending forward migrations with synthetic local fixtures. Do not use the hosted database as a disposable test database. No live payment or production change is authorized by this gate.

### Subsequent template-version reconciliation (2026-12-25)

After the owner confirmed a successfully restored backup of Bmw and explicitly authorized hosted migration changes, the 17 pending migrations from checkpoint `588a1b615f4ac1e052ef7f35e0a7360752307aff` were applied in order. Each newly applied ledger entry was matched to its repository SQL checksum before reconciling its automatically generated version to the source version. All 143 migration versions and names then matched, and the three launch template versions had corresponding immutable validation schemas. Existing site, publication, Gym member, membership and payment record counts were unchanged. The backup restoration itself was owner-attested, not independently performed here.

The follow-up catalogue availability migration exposes only published identity/version metadata to signed-in customers via column-level SELECT grants and RLS. The application checks the exact template and content-schema versions before offering draft creation; previews and existing-site access remain independent of this check. The creation RPC continues to enforce the same contract atomically.
