# BringMyWeb — staging and production release workflow

This is the manual playbook for developing templates and other features, testing them, and safely releasing them to customers. It is intended for a phone/Termux workflow as well as a desktop or cloud development environment. Read [template-maintenance.md](template-maintenance.md) for individual template and dashboard implementation.

## Start here — instructions for ChatGPT or any coding assistant

Read this entire guide and [template-maintenance.md](template-maintenance.md) before editing code, SQL, or deployment settings. This is the ongoing project operating manual, not permission to change production. Confirm the current Git branch, intended environment, latest migration records, and exact task using actual repository/hosting state. Ask for missing access or information rather than guessing. Use the testing folder and database for daily development; production writes and releases require explicit approval. Never expose credentials. Check the applicable tests and record what was actually verified.

Copy one of the reusable requests in section 10 into ChatGPT, together with this guide (and the HTML/design or bug details if appropriate).

## 1. Know which environment you are working on

| Setting | Production | Staging / testing |
|---|---|---|
| Supabase project | Bmw | BMW-Staging |
| Project reference | `noclvtkwkgyxatfjokra` | `gybhwscrnbzalhrgvgqi` |
| Supabase URL | `https://noclvtkwkgyxatfjokra.supabase.co` | `https://gybhwscrnbzalhrgvgqi.supabase.co` |
| Supabase dashboard | [Production](https://supabase.com/dashboard/project/noclvtkwkgyxatfjokra) | [Staging](https://supabase.com/dashboard/project/gybhwscrnbzalhrgvgqi) |
| Application | [Production Render site](https://bring-my-web.onrender.com) | localhost or a separate Render test service |
| Termux folder | `~/Bring-My-Web` (existing, production-connected) | `~/Bring-My-Web-Testing` |
| Local port | 3000 | 3001 |
| Local configuration | Own ignored `.env.local` | Own ignored `.env.local` |
| Git | `editing-plus-web-betterment` (release/base branch; confirm Render's current branch before releasing) | One feature branch at a time, e.g. `template/interactive-resume-v2` |
| Razorpay | Live, with production merchant configuration | Test only |
| Customer data | Real, private | Synthetic test accounts, sites, uploads, orders and responses |

The older Testing001 project (`vctyqqzedytovfsayqae`) is not the current staging target. Never select it by accident.

**Git is the source of truth for code and migration files.** Supabase is the running database. Render is the running application. Moving a Git branch or deploying Render does not automatically migrate Supabase. The database and app code both need to be compatible.

Never copy production Auth users, customer records, website documents, transactions, payment identifiers, affiliate commissions, private assets or secrets into staging. Schema definitions, access rules and approved non-customer configuration are what we synchronise.

## 2. Staging catch-up completed (31 December 2026)

Both missing production migrations were applied to **BMW-Staging only** through the migration connector, in order. Its history now records nine entries (the earlier six consolidated batches and role-grant alignment remain unchanged). Do not rerun the two SQL files or repair their history again.

| Repository migration file | Git blob SHA | Recorded staging migration version |
|---|---|---|
| [20261230085405_retire_legacy_site_creation.sql](../supabase/migrations/20261230085405_retire_legacy_site_creation.sql) | `f4eacc5ca0d1393356055b6648cd63b3bb0a330d` | `20261230212053` |
| [20261230095854_instant_sites.sql](../supabase/migrations/20261230095854_instant_sites.sql) | `8b1786fcd4b41a63bcf262616787f6dbfba59d6c` | `20261230212101` |

The connector-generated timestamps are not the original Git versions. The historical grouped baseline remains; do **not** run automatic `db push` until it is reconciled as described below.

### Verification results

- 10 registered template IDs (previously 4), 26 plan rows (previously 18). All six new template registrations, validation schemas, eight plans and their initial version snapshots match production.
- The retirement guard is enabled; the commercial readiness RPC returns true.
- Existing staging counts stayed at 3 Auth users, 2 websites, 2 billing orders, 0 enquiries and 0 media objects. No production records or credentials were copied.
- Metadata checks matched 266 constraints, 130 indexes, 37 table RLS settings, 36 policies (including storage), and one bucket's configuration. 149 app routine definitions matched after removing whitespace, excluding the readiness-base routine described below; effective execute grants for anon/authenticated/service_role matched across 150 app routines, and relation ACLs matched. Four routine ACL representations differ but effective role access matches. The 380 columns matched in type, nullability and defaults; three sites columns have different physical ordinal positions, which does not justify rewriting a table.
- 49 triggers matched; staging has one extra repo-defined metadata deletion guard, `site_assets_guard_metadata_delete`, from migration `20261222001000_complete_site_asset_deletion.sql`. Staging also retains the repo-defined stricter `billing_commercial_schema_status_base()` check for the older replacement RPC from `20261223065516_generic_commercial_entitlement_contract.sql`. Both safeguards were intentionally kept rather than weakened; production drift requires separate review, not automatic production changes. A retired BioStudio v1.0.0 schema row differs, and the managed production RLS event-trigger routine is absent from staging; neither was copied or modified.
- ClassLink's staging-only 7-day ₹12 and 30-day ₹300 prices and price history were retained (production ₹149 and ₹349). New template price rows match production. These are test settings, not production prices.
- Disposable database integration tests passed: `node tests/instant.postgres.mjs` (six templates; includes simulated billing and publishing) and `node tests/legacy-retirement.postgres.mjs` (old drafts preserved, new retired creations blocked, ClassLink creation allowed). These tests do not make real Razorpay charges.

**Status:** Database catch-up for current templates is complete. Production was read-only. No hosted backup/restore point was verified in this session; the two reviewed migrations are transactional and non-deleting. Staging is suitable for template development, but full hosted acceptance remains pending: verify its independent Render/local environment settings, real Google sign-in, actual authenticated uploads, and Razorpay Test checkout/webhook/publish. No deployment was initiated. Review the documented historical drift before changing related billing or deletion code.

## 3. One-time setup and preflight

### 3.1 Separate Termux folders (one-time setup)

Do not keep replacing Supabase or Razorpay variables each time you change branches. A Git branch is code, not an environment: switching branches does not switch your local database credentials.

Keep your existing `~/Bring-My-Web` production-connected copy unchanged. Create a separate clone once (if it already exists, use it rather than cloning over it):

```sh
cd ~
git clone -b editing-plus-web-betterment https://github.com/bhavishyacodz-main/Bring-My-Web.git Bring-My-Web-Testing
cd ~/Bring-My-Web-Testing
npm ci
```

Use the Node version specified in the current package.json. A private repository requires your own authorized GitHub access. A second clone and its dependencies use extra phone storage. Do not copy the production .env.local into the testing clone.

To update your **testing clone** on subsequent days:

```sh
cd ~/Bring-My-Web-Testing
git status
git fetch origin
git switch editing-plus-web-betterment
git pull --ff-only origin editing-plus-web-betterment
git log -1 --oneline
npm ci
```

If `git status` shows your own changes, commit them on their intended feature branch or back them up before switching; do not discard them. `npm ci` requires this repository's supported Node version (see `.nvmrc` and `package.json`).

### 3.2 Configure staging application credentials

Inside the testing clone, create your local configuration once from the current example, without overwriting an existing file:

```sh
cd ~/Bring-My-Web-Testing
test -f .env.local || cp .env.example .env.local
chmod 600 .env.local
nano .env.local
git check-ignore .env.local
git ls-files -- .env.local
```

The ignore check should report `.env.local`; the tracked-file check should return nothing. Stop if it is tracked. Git pulls and branch switches preserve ignored, untracked environment files in their own clones; never commit them or paste their contents into chat. Replace placeholders using **only BMW-Staging credentials**, including all required settings in the current .env.example. Do not use production exports in the testing shell. Use the actual application origin:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://gybhwscrnbzalhrgvgqi.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<staging publishable key>
SUPABASE_SERVICE_ROLE_KEY=<staging server-only service role key>
NEXT_PUBLIC_APP_URL=http://localhost:3001
APP_URL=http://localhost:3001
RAZORPAY_MODE=test
RAZORPAY_KEY_ID=<rzp_test_ key ID>
RAZORPAY_KEY_SECRET=<test key secret>
RAZORPAY_WEBHOOK_SECRET=<test endpoint signing secret>
BILLING_LIVE_COMMERCIAL_APPROVED=false
CRON_SECRET=<separate random staging secret of at least 32 characters>
BRINGMYWEB_OWNER_USER_IDS=<your staging Auth user UUID, if owner testing is needed>
```

The placeholders are not real keys. Obtain them using the respective dashboards; never paste them into chat, Git, screenshots or a public environment variable. Preserve the other required settings from `.env.example`. In Render staging, use the staging HTTPS URL instead of localhost. Google OAuth and Supabase Auth site/redirect URLs must include the correct staging/local origin and the staging Supabase callback; for example, the Google authorised redirect URI for this project is https://gybhwscrnbzalhrgvgqi.supabase.co/auth/v1/callback and the application redirect is http://localhost:3001/auth/callback (with a permitted next query as used by the app). Register the corresponding actual HTTPS staging application callback when hosting it. The Live production setup remains separate. Sign in to staging and use its own user UUID in the owner allow-list: OAuth account email may be identical, but user IDs are independent. Configure the Razorpay Test webhook against the staging HTTPS origin plus `/api/billing/razorpay/webhook` (the current route); localhost is not directly reachable by Razorpay.

Production Render must keep its own production variables, `RAZORPAY_MODE=live` only when authorised and configured, matching `rzp_live_` keys, production-specific webhook and approved commercial setting. Never copy the whole environment variable list between services. Do not use a live key to test a feature.

### 3.3 Start the correct application in Termux

**Daily development — testing only.** Run in the testing folder. The first command checks the effective Next.js development configuration (including inherited shell variables and other local env files) without printing secret values. If it fails, stop and correct the testing configuration. It is a safety check, not a full credential verification.

```sh
cd ~/Bring-My-Web-Testing
node -e 'require("@next/env").loadEnvConfig(process.cwd(),true); const e=process.env; if(e.NEXT_PUBLIC_SUPABASE_URL!=="https://gybhwscrnbzalhrgvgqi.supabase.co" || e.RAZORPAY_MODE!=="test" || !e.RAZORPAY_KEY_ID?.startsWith("rzp_test_") || e.BILLING_LIVE_COMMERCIAL_APPROVED!=="false" || e.NEXT_PUBLIC_APP_URL!=="http://localhost:3001" || e.APP_URL!=="http://localhost:3001"){console.error("STOP: testing environment configuration mismatch");process.exit(1)} console.log("Testing environment selected")' && npm run dev -- --hostname 0.0.0.0 --port 3001
```

Open http://localhost:3001. The repository's dev script already uses Webpack for Termux compatibility. Use Ctrl+C to stop the local server.

**Production-connected maintenance copy — only when explicitly necessary.**

```sh
cd ~/Bring-My-Web
npm run dev -- --hostname 127.0.0.1 --port 3000
```

Open http://localhost:3000 on the phone. This copy accesses the real database; do not use it for experimental edits, automated tests, customer data changes or checkout experiments. Prefer inspecting the deployed production site read-only. Do not expose this local server to a network. Keep its existing credentials/protected configuration separate. Do not run both apps in the same browser profile concurrently if cookies or authentication interfere; use distinct browser profiles or sign out before switching. Hosting configuration is independent of these Termux files.

### 3.4 Check both projects before touching SQL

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

For future gaps, inspect the exact unapplied files and their prerequisites. If the target already has part of a change, stop and reconcile rather than rerunning a non-idempotent migration. The two files in section 2 are already applied; their recorded staging timestamps differ from the Git filenames. Keep the documented staging-specific pricing and safeguards unless a separate reviewed change authorizes otherwise.

### A3. Apply verified pending migrations to staging only

**Preferred:** use a supported migration runner with an explicit staging target and a recorded migration version. The CLI supplied by this repo currently reports 3.7.0; inspect its help before using it on your phone:

```sh
npx --no-install supabase --version
npx --no-install supabase migration list --help
npx --no-install supabase migration repair --help
npx --no-install supabase db push --help
```

The CLI's modern explicit target option is `--remote=<ref>`. It requires an authenticated CLI account with access to that project and may require database connection credentials. Some Android/Termux environments cannot run its native binary. Use a supported computer or cloud dev environment if needed.

**Current staging baseline warning:** do NOT run `db push` or `db push --include-all` on the present remote histories. The staging baseline and connector-generated migration records do not match individual repository filenames; an ordinary push can reject the mismatch or attempt old SQL. A history repair is not a schema migration. Never bulk-mark migration versions as applied based on names alone, never delete old history rows just to make a tool green, and never run `db reset` against a hosted project.

For this existing grouped-history situation, use an explicit reviewed migration application, one file at a time, with correct history recording. A qualified developer/agent should do the first catch-up if you are not comfortable reviewing SQL. If you use the Dashboard SQL Editor because Termux cannot use the runner, follow this controlled fallback (remote direct SQL normally bypasses migration history):

1. Open the exact committed SQL file on GitHub. Review it for the target and whether it is transactional. These two candidate files are transaction-compatible and use SET LOCAL. For a *new* migration, check whether it already contains transaction boundaries or operations requiring separate transactions before wrapping it.
2. Select **BMW-Staging** at [its SQL Editor](https://supabase.com/dashboard/project/gybhwscrnbzalhrgvgqi/sql/new). For each genuinely unapplied, transactional file, paste the complete file between an explicit `BEGIN;` and `COMMIT;` in one execution. For future releases, apply each pending file in its dependency order and verify before applying the next. The retirement and instant migrations have already been applied; do not repeat them. Do not submit partial snippets, use production's editor, or click Run a second time to see if it worked.
3. If an execution errors, roll back the transaction if still open; inspect actual state and the error, and stop. Do not skip failed statements.
4. After confirming all intended objects and rows exist and the tests pass, record the exact successful file/version, checksum and environment in the release record (section 8). SQL Editor does not automatically record the Git migration version. Use the supported history-repair process to mark **only that verified applied file** in the correct history, if it is not already recorded. For CLI 3.7.0 the command shape is (historical examples only; **do not execute these two commands now**):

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

Repeat the SQL checks from 3.4. For this particular catch-up we expect the six new registry IDs, 10 total registry IDs and 26 plan rows (unless a separately approved change alters the counts), true for the retirement guard and billing readiness. Check the new 3- and 15-day plans, template schema rows, different trial/multiple-site rules, enquiry capability and grant/RLS parity.

Do not delete retired template records or legacy sites; this migration blocks new creation, not their historical access.

Update staging application code to the matching base commit (local `git pull --ff-only` or deploy that commit to the separate staging service) and run the tests in section 6. Do not copy production users, trial history, payments or affiliate records. Database catch-up enables development; complete the hosted acceptance checklist before releasing changes to production.

## 5. Direction B — staging to production after developing a template

### B1. Create a fresh feature branch after staging is up to date

```sh
cd ~/Bring-My-Web-Testing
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

Local app: use the checked staging startup command in section 3.3, from `~/Bring-My-Web-Testing` (port 3001).

On the phone open http://localhost:3001. Use staging credentials. The local server cannot receive external Razorpay webhooks without an appropriate reachable test endpoint; use the staging hosted URL for full webhook verification.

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

## 10. Reusable ChatGPT requests

Give the assistant this guide and the current repository URL, and choose one request below. A free ChatGPT session may lack connected tools; ask for manual commands if necessary. Never share real secrets.

### Develop or improve a template in testing

> Read docs/staging-production-workflow.md and docs/template-maintenance.md from the latest BringMyWeb repository. Work only in ~/Bring-My-Web-Testing (BMW-Staging gybhwscrnbzalhrgvgqi, Razorpay Test, localhost:3001) on a new or existing appropriate feature branch. I will provide my HTML/design or feature request. Integrate it into the existing template architecture, make customization and content persistent, implement matching preview/published output, site-specific dashboard and enquiries where relevant, gallery cover, responsive and accessible editor, billing plan and trial compatibility. Keep existing customers and older document versions working. Put necessary schema changes into new reviewed migrations; verify the actual migration history before applying to staging. Test all relevant flows and run the repository checks; fix failures. Commit only related changes and explain what remains unverified. Do not modify production or deploy to production. If access is unavailable, give me the precise manual commands and files to edit.

### Testing → production release

> Read both maintenance guides. Identify the exact testing feature branch and current production release branch/deployed commit. Audit the completed changes, resolve conflicts against the latest production base, test code and migrations in BMW-Staging and run all applicable checks. Identify only genuinely pending compatible production migrations, backup/recovery path, hosting auto-deploy settings and exact release commit. Show the release plan and obtain my explicit approval before changing production or deploying. After approval, follow Direction B: apply only reviewed compatible migrations, merge and deploy the approved commit and smoke-test the live application, preserving existing users, sites, payments, affiliate records, flags, prices and production credentials. Never transfer test data, secrets or test entitlements; never initiate a Live payment without explicit authorization. Record migration versions, commit, deployment and actual tests in this guide or release record. Stop on failure. Do not claim unverified success. Provide manual steps if tools are unavailable.

### Production → testing catch-up

> Read both maintenance guides. I made changes directly in production. Treat production as read-only. Inspect the deployed branch, Git commits, migration histories, schema, policies, grants, triggers, storage settings, template registry and plan versions. Identify missing changes while preserving unfinished staging work and legitimate test-only settings, stricter safeguards and test data. Bring the latest production code into the testing workflow and apply only verified missing migrations to BMW-Staging, following Direction A and the recorded grouped-baseline/connector history precautions. Never copy production accounts, customer data, payments, entitlements, assets or secrets. Never reset or blindly push an entire migration history. Verify schema readiness and relevant test flows using synthetic data and Test Razorpay, update the synchronization record in the appropriate testing/documentation branch, and give the next Termux commands. Do not modify or deploy production. State all remaining differences and verification gaps; give manual commands if access is unavailable.

References: [Supabase deployment/migration workflow](https://supabase.com/docs/guides/deployment/database-migrations), [Supabase CLI reference](https://supabase.com/docs/reference/cli), [template maintenance guide](template-maintenance.md).


## 11. Birthday Surprise v2 — staging release record (31 December 2026)

- Production checkpoint: `editing-plus-web-betterment` at `1d4d002812652753b68c26b103006d1d4d0e7eca`.
- Feature branch: `template/birthday-surprise-v2`; implementation commit `a634405adb8ed00a8862c30002f7cecf689b2c64`, envelope animation follow-up `3b14b78b846f80255cd3f58bae88d808bdf9bb6f`.
- Migration: `supabase/migrations/20261231071538_birthday_surprise_studio.sql`; Git blob `68a9497b34bebefe712dc9500299e9cc5a1cdbf6`.
- BMW-Staging (`gybhwscrnbzalhrgvgqi`): connector applied the reviewed file as migration version `20261231072242`, name `bmw_staging_20261231071538_birthday_surprise_studio`. **Already applied: do not replay the original filename or blindly push migration history.**
- Staging post-check: Birthday package 1.1.0, schema 2, 3 days ₹29 / 7 days ₹59, no trial, billing readiness true; existing site count unchanged (2). No birthday drafts existed before the migration.
- Verification: 75 focused tests passed; disposable Postgres integration across all six instant templates passed including birthday persistence, foreign media rejection, simulated checkout and expiry; TypeScript passed; production build and lint passed before the final envelope animation adjustment. Browser component fixture passed mobile and desktop interaction checks; this is not authenticated application testing.
- Pending: authenticated staging Google login, photo upload and persistence, real Razorpay **Test** checkout and webhook, and the resulting published recipient link. No real payment was initiated and no hosting deployment was made. Run full repository checks before release approval.
- Production Bmw (`noclvtkwkgyxatfjokra`): read-only verification confirmed Birthday 1.0.0, previous ₹49 / ₹99 prices, and billing readiness true. No production migration, merge or deployment performed.
- Release only via Direction B after staging approval, confirming backup/recovery and compatibility with the current production data. The migration retains historical publications and plan versions; do not reset a database or copy staging customer data.


## 12. Manual CI verification for the template engine

Both verification workflows remain `workflow_dispatch` only. Approved branch targets are `feature/template-engine-v2`, `perfection-started-0.1`, `editing-plus-web-betterment`, and the historical `work/unified-studio-replacement`. Committing changes must not start GitHub Actions. The jobs use the selected exact commit and disposable local database services, never hosted customer databases.

`npm run test:postgres` and `npm run check:all` include the same PostgreSQL contracts, including instant publishing and studio listing/price controls. `npm run typecheck` regenerates Next.js route types before checking without incremental caching. A regression test detects database contract coverage drift and changes to the manual branch allowlist.

GitHub requires a manually dispatched workflow to exist on the repository's default branch. As of this change, `main` is the default branch and lacks both workflow files. Installing those definitions on `main` or changing the default branch requires separate owner approval. Do not merge application code into `main` merely to enable Actions. Do not dispatch CI without explicit authorization. Local verification does not constitute a successful hosted workflow run or production acceptance.

The legacy database workflow also previously rejected committed historical policy and function replacements. The migration-history guard now checks exact hashes of those existing files and continues to reject new unreviewed replacement statements and destructive table/column/schema/truncate statements. It does not authorize a new migration or replace the local database replay and RLS checks. Review new replacement migrations explicitly before updating the baseline.
