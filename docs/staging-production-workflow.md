# BringMyWeb — staging and production release workflow

This is the manual playbook for developing templates and other features, testing them, and safely releasing them to customers. It is intended for a phone/Termux workflow as well as a desktop or cloud development environment. Read [template-maintenance.md](template-maintenance.md) for individual template and dashboard implementation.

## 1. Know which environment you are working on

| Setting | Production | Staging / testing |
|---|---|---|
| Supabase project | Bmw | BMW-Staging |
| Project reference | `noclvtkwkgyxatfjokra` | `gybhwscrnbzalhrgvgqi` |
| Supabase URL | `https://noclvtkwkgyxatfjokra.supabase.co` | `https://gybhwscrnbzalhrgvgqi.supabase.co` |
| Supabase dashboard | [Production](https://supabase.com/dashboard/project/noclvtkwkgyxatfjokra) | [Staging](https://supabase.com/dashboard/project/gybhwscrnbzalhrgvgqi) |
| Application | [Production Render site](https://bring-my-web.onrender.com) | localhost or a separate Render test service |
| Git | `editing-plus-web-betterment` (release/base branch; confirm Render's current branch before releasing) | One feature branch at a time, e.g. `template/interactive-resume-v2` |
| Razorpay | Live, with production merchant configuration | Test only |
| Customer data | Real, private | Synthetic test accounts, sites, uploads, orders and responses |

The older Testing001 project (`vctyqqzedytovfsayqae`) is not the current staging target. Never select it by accident.

**Git is the source of truth for code and migration files.** Supabase is the running database. Render is the running application. Moving a Git branch or deploying Render does not automatically migrate Supabase. The database and app code both need to be compatible.

Never copy production Auth users, customer records, website documents, transactions, payment identifiers, affiliate commissions, private assets or secrets into staging. Schema definitions, access rules and approved non-customer configuration are what we synchronise.

## 2. Current gap (observed 31 December 2026; recheck before executing)

The production database reported 172 migration history entries, 10 registered template IDs and 26 commercial plan rows. BMW-Staging reported 7 history entries, 4 registered template IDs and 18 commercial plan rows. Its six baseline batches cover migrations through 20261229235543, plus a grants-alignment migration. Thus the history counts are **not** a count of missing migrations: earlier SQL was grouped into batches on staging.

Two newer production migration files are candidates for staging catch-up, in this order:

1. [20261230085405_retire_legacy_site_creation.sql](../supabase/migrations/20261230085405_retire_legacy_site_creation.sql) — protects old websites while preventing new creation of retired designs.
2. [20261230095854_instant_sites.sql](../supabase/migrations/20261230095854_instant_sites.sql) — six new designs, template schemas, plans including three-day and fifteen-day durations, trial/creation rules and enquiry eligibility.

The inspection found both missing from the staging history, the retirement trigger absent, and all six instant design registrations absent. Both databases currently returned true for the commercial readiness RPC. Two ClassLink plan prices differ (production ₹149 / ₹349 for 7 / 30 days, staging ₹12 / ₹300), apparently test-specific configuration; their purpose should be confirmed before changing them. Routine-definition fingerprints also showed a genuine difference in `public.billing_commercial_schema_status_base()` after ignoring whitespace, in addition to the expected differences from the two candidate migrations. The production version does not require an older provider-order replacement function in its readiness predicate; staging's version does. Review and reconcile that difference if appropriate as a separate tracked change, and do not assume the managed RLS event-trigger function `public.rls_auto_enable()` belongs in app migrations.

These findings are read-only. A complete schema/grants/storage parity review and successful staging checkout are required before declaring staging up to date.

## 3. One-time setup and preflight

### 3.1 Get the latest Git code (Termux)

```sh
cd ~/Bring-My-Web
git status
git fetch origin
git switch editing-plus-web-betterment
git pull --ff-only origin editing-plus-web-betterment
git log -1 --oneline
npm ci
```

If `git status` shows your own changes, commit them on their intended feature branch or back them up before switching; do not discard them. `npm ci` requires this repository's supported Node version (see `.nvmrc` and `package.json`).

### 3.2 Configure staging application credentials

Make a local `.env.local` (not tracked by Git), based on `.env.example`. Use the staging project's own credentials and the actual application origin:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://gybhwscrnbzalhrgvgqi.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<staging publishable key>
SUPABASE_SERVICE_ROLE_KEY=<staging server-only service role key>
NEXT_PUBLIC_APP_URL=http://localhost:3000
APP_URL=http://localhost:3000
RAZORPAY_MODE=test
RAZORPAY_KEY_ID=<rzp_test_ key ID>
RAZORPAY_KEY_SECRET=<test key secret>
RAZORPAY_WEBHOOK_SECRET=<test endpoint signing secret>
BILLING_LIVE_COMMERCIAL_APPROVED=false
BRINGMYWEB_OWNER_USER_IDS=<your staging Auth user UUID, if owner testing is needed>
```

The placeholders are not real keys. Obtain them using the respective dashboards; never paste them into chat, Git, screenshots or a public environment variable. Preserve the other required settings from `.env.example`. In Render staging, use the staging HTTPS URL instead of localhost. Google OAuth and Supabase Auth site/redirect URLs must include the correct staging/local origin and the staging Supabase callback; for example, the Google authorised redirect URI for this project is https://gybhwscrnbzalhrgvgqi.supabase.co/auth/v1/callback and the application redirect is http://localhost:3000/auth/callback (with a permitted next query as used by the app). Register the corresponding actual HTTPS staging application callback when hosting it. The Live production setup remains separate. Sign in to staging and use its own user UUID in the owner allow-list: OAuth account email may be identical, but user IDs are independent. Configure the Razorpay Test webhook against the staging HTTPS origin plus `/api/billing/razorpay/webhook` (the current route); localhost is not directly reachable by Razorpay.

Production Render must keep its own production variables, `RAZORPAY_MODE=live` only when authorised and configured, matching `rzp_live_` keys, production-specific webhook and approved commercial setting. Never copy the whole environment variable list between services. Do not use a live key to test a feature.

### 3.3 Check both projects before touching SQL

Open the Supabase SQL Editor in each project, separately. Confirm the project reference shown in the URL before running a query.

Run these read-only checks in both:

```sql
select version, name
from supabase_migrations.schema_migrations
order by version;

select template_id, template_version, publication_status
from public.site_template_registry
order by template_id;

select template_id, duration_days, price_inr, is_active
from public.commercial_plan_catalog
order by template_id, duration_days;

select public.billing_commercial_schema_status_v2() as billing_ready;

select exists (
  select 1 from pg_trigger
  where tgname = 'sites_block_retired_creation'
    and tgrelid = 'public.sites'::regclass
    and not tgisinternal
) as retired_creation_guard;
```

For schema checks beyond this initial inventory, compare relevant columns, function definitions/signatures, constraints, row-level policies, indexes, triggers, relation/execute grants and storage bucket/policy settings in the two projects. Use metadata, not customer data. Some environment-specific values and Supabase-managed objects may legitimately differ.

For example, these read-only fingerprints help identify mismatched app routines and constraints (they are not sufficient proof of behaviour or security):

```sql
select 'routine' as kind,
       n.nspname || '.' || p.proname || '(' ||
       pg_get_function_identity_arguments(p.oid) || ')' as object,
       md5(pg_get_functiondef(p.oid)) as fingerprint
from pg_proc p join pg_namespace n on p.pronamespace = n.oid
where n.nspname in ('public','private') and p.prokind in ('f','p')
union all
select 'constraint', n.nspname || '.' || c.relname || '.' || co.conname,
       md5(pg_get_constraintdef(co.oid))
from pg_constraint co join pg_class c on co.conrelid = c.oid
join pg_namespace n on c.relnamespace = n.oid
where n.nspname in ('public','private')
order by 1,2;
```

Differences can be formatting, app drift or managed Supabase objects. Inspect individual definitions and migration history before deciding what to change. A green readiness RPC alone does not prove parity.

Before a remote write, verify an appropriate backup/recovery path for that project, particularly before any production release. Check the actual available backup feature or make an encrypted, access-controlled backup using a supported database export workflow. Never commit dumps to Git. If you cannot verify a recovery path, postpone risky schema changes.

## 4. Direction A — production to staging

Use this when production received an approved release or urgent fix that is missing on staging.

### A1. Update the base branch

Repeat section 3.1. Confirm that the production SQL and code changes have corresponding committed migration files. For a direct SQL change not captured in Git, reconstruct/review an equivalent versioned migration first; do not simply copy private database content. If a migration file is already used by either database, never rewrite it.

### A2. Make a release checklist

Use the current migration history and schema inspection to identify the exact unapplied files. Include dependencies and any configuration-only changes. Exclude earlier baseline SQL that has already been executed.

For the currently observed gap, inspect the two files in section 2. Check their prerequisites (especially the precise function and constraint definitions expected by the instant migration). If the target already has part of a change, stop and reconcile rather than rerunning a non-idempotent migration. Resolve the billing-readiness difference through a reviewed reconciliation, and separately decide whether to preserve the cheaper ClassLink staging test prices or match production. Record that decision.

### A3. Apply verified pending migrations to staging only

**Preferred:** use a supported migration runner with an explicit staging target and a recorded migration version. The CLI supplied by this repo currently reports 3.7.0; inspect its help before using it on your phone:

```sh
npx --no-install supabase --version
npx --no-install supabase migration list --help
npx --no-install supabase migration repair --help
npx --no-install supabase db push --help
```

The CLI's modern explicit target option is `--remote=<ref>`. It requires an authenticated CLI account with access to that project and may require database connection credentials. Some Android/Termux environments cannot run its native binary. Use a supported computer or cloud dev environment if needed.

**Current staging baseline warning:** do NOT run `db push` or `db push --include-all` on the present remote histories. The seven grouped staging records do not match individual repository filenames; an ordinary push can reject the mismatch or attempt old SQL. A history repair is not a schema migration. Never bulk-mark migration versions as applied based on names alone, never delete old history rows just to make a tool green, and never run `db reset` against a hosted project.

For this existing grouped-history situation, use an explicit reviewed migration application, one file at a time, with correct history recording. A qualified developer/agent should do the first catch-up if you are not comfortable reviewing SQL. If you use the Dashboard SQL Editor because Termux cannot use the runner, follow this controlled fallback (remote direct SQL normally bypasses migration history):

1. Open the exact committed SQL file on GitHub. Review it for the target and whether it is transactional. These two candidate files are transaction-compatible and use SET LOCAL. For a *new* migration, check whether it already contains transaction boundaries or operations requiring separate transactions before wrapping it.
2. Select **BMW-Staging** at [its SQL Editor](https://supabase.com/dashboard/project/gybhwscrnbzalhrgvgqi/sql/new). For each genuinely unapplied, transactional file, paste the complete file between an explicit `BEGIN;` and `COMMIT;` in one execution. Apply the retirement migration first, then verify it; apply the instant migration second, then verify it. Do not submit partial snippets, use production's editor, or click Run a second time to see if it worked.
3. If an execution errors, roll back the transaction if still open; inspect actual state and the error, and stop. Do not skip failed statements.
4. After confirming all intended objects and rows exist and the tests pass, record the exact successful file/version, checksum and environment in the release record (section 8). SQL Editor does not automatically record the Git migration version. Use the supported history-repair process to mark **only that verified applied file** in the correct history, if it is not already recorded. For CLI 3.7.0 the verified command shape is:

```sh
# These are examples for the two specific files above, ONLY after verifying
# each was actually applied successfully to BMW-Staging and is not recorded.
npx --no-install supabase migration repair 20261230085405 --status applied --remote=gybhwscrnbzalhrgvgqi --yes
npx --no-install supabase migration repair 20261230095854 --status applied --remote=gybhwscrnbzalhrgvgqi --yes
```

These commands repair history metadata; they do not apply SQL. Never run them as a substitute for the preceding checks. If CLI access is unavailable, keep the release record and ask an authorised developer/agent to record and verify history before using any automatic push. If using a migration connector instead, it may generate a different timestamp; map the applied migration to the exact Git filename/hash in the release record and avoid double application.

Long-term, have a developer audit the grouped baseline against production and repository history, and design a reviewed one-time history reconciliation. Only once the histories truly correspond, use explicit-target `db push --dry-run --skip-vault` and inspect the exact pending list before an actual push. Do not force a history rewrite.

**Future CLI route only after history reconciliation:** these commands explicitly choose the environment. The dry run must show precisely the approved pending migration files and nothing else. If it fails or shows older/unapproved files, stop. Do not run the second command unless the first was reviewed and the target backup and release conditions are satisfied.

```sh
# Staging (after reconciled histories)
npx --no-install supabase db push --dry-run --skip-vault --remote=gybhwscrnbzalhrgvgqi
npx --no-install supabase db push --skip-vault --remote=gybhwscrnbzalhrgvgqi --yes
```

```sh
# Production (after reconciled histories, approval and successful staging tests)
npx --no-install supabase db push --dry-run --skip-vault --remote=noclvtkwkgyxatfjokra
npx --no-install supabase db push --skip-vault --remote=noclvtkwkgyxatfjokra --yes
```

Production commands are examples for the future release procedure in section 5, not instructions to push staging's pending work now. Do not use --include-all, --include-seed or --include-roles casually.

### A4. Verify staging after applying

Repeat the SQL checks from 3.3. For this particular catch-up we expect the six new registry IDs, 10 total registry IDs and 26 plan rows (unless a separately approved change alters the counts), true for the retirement guard and billing readiness. Check the new 3- and 15-day plans, template schema rows, different trial/multiple-site rules, enquiry capability and grant/RLS parity.

Do not delete retired template records or legacy sites; this migration blocks new creation, not their historical access.

Update staging application code to the matching base commit (local `git pull --ff-only` or deploy that commit to the separate staging service) and run the tests in section 6. Do not copy production users, trial history, payments or affiliate records. Staging is ready for future development only after these checks pass.

## 5. Direction B — staging to production after developing a template

### B1. Create a fresh feature branch after staging is up to date

```sh
cd ~/Bring-My-Web
git status
git switch editing-plus-web-betterment
git pull --ff-only origin editing-plus-web-betterment
git switch -c template/interactive-resume-v2
npm ci
```

Provide your HTML and the template-maintenance guide to the coding assistant. If only a visual change is needed, there may be no database migration. If adding new persistent fields, a template ID, plans or response functionality, put every database change into a reviewed migration. For a supported CLI, generate a new file with:

```sh
npx --no-install supabase migration new upgrade_interactive_resume
```

Inspect the produced filename and write the SQL. If the clock produces a timestamp earlier than already deployed versions (especially this project's existing future-dated migration history), stop; coordinate a unique version later than every recorded repo/release version. Do not rename applied migrations. Keep changes additive and compatible with old code and saved documents where possible. Follow the template-maintenance guide for schema/version upgrades.

Apply the exact new migration to **BMW-Staging first**, using the reviewed procedure in A3. Test with synthetic data and Test Razorpay. If a migration is applied and later needs correction, create a new follow-up migration rather than rewriting the first. Keep track of staging-only experimental migrations; do not silently carry them to production.

Avoid several partially finished feature branches changing the same shared staging database at once. For multiple templates, test one and finish or use a deliberately reviewed staging integration branch with an explicit list of all applied migrations; never assume a branch is tested against a schema that has unrelated unreleased changes.

### B2. Run tests and commit the feature

See section 6. Then select only related files. Example for an existing instant template (adjust reviewed paths to include all your actual changes):

```sh
git status
git diff --check
git add src/features/templates/instant/ supabase/migrations/ tests/
git diff --cached
git commit -m "Improve interactive resume template"
git push -u origin template/interactive-resume-v2
```

Do not commit credentials, personal data or backups. If there is no migration or changes elsewhere, adjust the paths and review the actual diff. Open a GitHub pull request into `editing-plus-web-betterment`, but do not merge yet.

### B3. Prepare the release

Production might have changed while you worked. Fetch the latest release branch and merge it into your feature branch before final testing; resolve conflicts deliberately.

```sh
git fetch origin
git switch template/interactive-resume-v2
git merge origin/editing-plus-web-betterment
```

If a newer production migration arrived, reconcile staging using Direction A without replaying the feature's already applied migrations. If it conflicts with the pending feature migration, stop and review. Run the feature checks again on the final integrated code/schema. Push the updated branch and review the PR.

Identify the exact approved commit and migrations to release. A feature that failed tests, relies on an uncommitted SQL change, requires staging-only test records, or has a non-compatible migration cannot be promoted.

Check production backups, service branch, health and automatic deployment settings in Render. Do not let a merge deploy code requiring database changes before those compatible migrations are applied. Arrange a controlled release window: turn off auto-deploy temporarily if needed (note its previous setting). If old code cannot tolerate the new database schema, design a phased migration/compatibility release; do not do a live breaking migration with customers using the application.

### B4. Apply only the new, approved migrations to Bmw

Open [production SQL Editor](https://supabase.com/dashboard/project/noclvtkwkgyxatfjokra/sql/new), double-check the project ID and history, and apply **only** the exact pending, reviewed migration files that already passed staging. Do not dump staging over production, do not run staging test seeds, do not apply test-price edits or Test payment records.

If using a reviewed explicit migration runner, point it to `noclvtkwkgyxatfjokra` and verify the exact pending set; if using the controlled SQL Editor fallback, use the same transactional/review/recording rules from A3, with the *production* project explicitly selected. Any history repair must use the actual verified production version and project reference; never reuse the example staging catch-up commands. Run schema/readiness/security checks immediately. If the migration fails, stop the release and investigate. Keep the old compatible app running.

### B5. Merge and deploy the approved code

Once the compatible production migration succeeds (or if none is needed):

1. Merge the reviewed pull request into `editing-plus-web-betterment` via GitHub. Record the actual merged SHA.
2. In Render, open the **production** BringMyWeb service and check the configured Git branch and environment. Use its manual deployment option for the merged/latest approved commit, if auto-deploy was disabled. Do not deploy a feature branch to the production service.
3. Wait for successful build and health. Check the public site, then sign in as a suitable owner/test customer without changing real customer entitlements.
4. Verify actual updated template, existing customers' published links, private draft/editor, billing plan selection and the relevant dashboard. Run the production smoke checklist in section 6.
5. Record the release and restore the previous auto-deploy setting only if it matches your intended operational policy.

If you need to test a genuine Live payment, do it as a separate explicitly approved end-to-end verification with an authorised payment method and small intended purchase. Staging Test checkout does not prove Live provider integration is healthy. Never generate fabricated payments or commissions or refund money without authorisation.

## 6. Test checklist (every release)

Local app:

```sh
npm run dev -- --hostname 0.0.0.0
```

On the phone open http://localhost:3000. Use staging credentials. The local server cannot receive external Razorpay webhooks without an appropriate reachable test endpoint; use the staging hosted URL for full webhook verification.

Automated checks (use the repo's disposable test DB fixtures for database tests; never point destructive test scripts at Bmw or BMW-Staging):

```sh
npm run typecheck
npm run lint
npm test
node tests/instant.postgres.mjs
npm run check:all
```

Review scripts' environment safety checks and prerequisites before running; passing unit checks does not prove all browser flows worked. Add tests for the specific new feature.

Manual staging verification:

- Google login and owner dashboard with staging UUID; correct project URL and distinct test keys.
- Catalogue preview → create draft → customise → save/reopen → uploaded media → private preview.
- Two accounts and, where permitted, two websites under the same account. Data and assets stay isolated.
- Correct plan, trial and duration; Test Razorpay success, cancellation/retry, signed webhook handling and expiration/renewal. Test payments must not unlock Live or create affiliate commissions.
- Public link in a signed-out browser, correct template, visitor interaction and private scoped dashboard/export if required.
- Small-screen and desktop, dark and light editor appearance, old saved documents, older published sites, loading/error states.
- Review DB advisors, RLS, grants and storage policies for new database surfaces. Record any nonpassing check.

Production smoke test after release: verify health and existing published sites, authentication, newly deployed gallery/editor/preview, expected prices, authorised owner/dashboard access and availability of the payment flow. Never run a destructive test, test-mode transaction or fabricated customer data against production.

## 7. Problems or rollback

- **Staging behind after a production hotfix:** do Direction A again, then merge the release branch into the active feature branch and retest.
- **SQL fails on staging:** stop, check migration prerequisites and actual state, and repair via a new reviewed file if earlier migration was recorded.
- **SQL succeeds but app deploy fails:** if migration is backwards compatible, leave schema intact and redeploy the previous healthy code commit; investigate the new release. Do not blindly reverse SQL or restore over new customers' data.
- **Production schema change is faulty:** stop and prepare a reviewed forward fix or approved recovery plan. Database restore is a last resort and can lose changes after the backup; never restore without assessing impact and authorisation.
- **Migration histories disagree:** do not use reset, include-all, arbitrary repair or delete history entries. Inspect schema and map the exact original files to actual applied SQL first.
- **No migration:** if the change is purely UI/code and schema-compatible, follow the Git/test/deploy steps in Direction B; no SQL or history repair is needed.

## 8. Release record (copy for each change)

Store this with the release PR or in a separate Markdown file in docs (no credentials or customer records):

```text
Feature:
Base production commit:
Feature branch / approved commit:
Migration file(s) and Git blob SHA / SHA-256:
Staging project: gybhwscrnbzalhrgvgqi
Staging applied version(s) or connector batch mapping:
Staging results and date:
Any test-only configuration differences:
Production project: noclvtkwkgyxatfjokra
Production backup/recovery reference (no credentials):
Production applied version(s) and date:
Merged/deployed SHA:
Production smoke-test result:
Known limitations / rollback plan:
```

From Termux, inspect a committed migration checksum with `git hash-object supabase/migrations/<actual-filename>.sql` (replace the placeholder) or `sha256sum`. Compare the exact approved version before applying; a checksum is not a substitute for reading SQL. If the file differs, stop and review.

## 9. The repeating cycle, in one sentence

**Production hotfix → update Git → reconcile staging; otherwise start from synced staging → develop on a feature branch → test migrations and code → apply compatible approved migrations to production → merge and deploy the exact reviewed commit → verify and record.**

References: [Supabase deployment/migration workflow](https://supabase.com/docs/guides/deployment/database-migrations), [Supabase CLI reference](https://supabase.com/docs/reference/cli), [template maintenance guide](template-maintenance.md).
