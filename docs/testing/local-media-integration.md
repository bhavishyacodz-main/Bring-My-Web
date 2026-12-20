# Local authenticated media integration

This suite is destructive to its local test fixtures. Run it only against a disposable Supabase stack and a local Next.js process. It must never be pointed at a hosted Supabase project, shared development database, staging environment, or production environment.

## Safety boundary

The test harness rejects non-loopback HTTP URLs for all three endpoints:

- Supabase: `NEXT_PUBLIC_SUPABASE_URL`
- Next.js: `APP_URL`
- Mailpit: `MAILPIT_URL`

Allowed hosts are `localhost`, `127.0.0.1`, and `[::1]`. URLs must use HTTP and cannot contain credentials, paths, query strings, or fragments. Use only the ephemeral service-role key printed by the local Supabase CLI; never copy a hosted key into this environment.

The integration suite creates synthetic users, sites, metadata and Storage objects. It temporarily changes the local `site-media` bucket size limit and writes a draft snapshot. Media cleanup removes Storage objects before metadata. If Storage removal fails, its metadata is deliberately retained and the process exits unsuccessfully so the object remains traceable. Draft and bucket restoration failures are also surfaced as test failures.

## Prerequisites

- Node.js version satisfying the repository's `engines` field.
- Dependencies installed from the committed lockfile.
- Docker running.
- Supabase CLI available through the repository's pinned dependency.
- A disposable local Supabase project configured by `supabase/config.jsonc`.
- A production-mode Next.js app running on localhost.
- Local email capture available through Mailpit.

Do not run `supabase link`, `supabase db push`, `supabase migration up --linked`, or any deployment command as part of this procedure.

## Android / Termux limitation

The full authenticated integration suite requires a local Supabase stack (Auth, Postgres, Storage and Mailpit). The pinned Supabase CLI does not support the Android Node runtime used by Termux, so this stack cannot be started through the repository's CLI there.

On Android, `npm run test:local-auth` now exits early with an explicit `SKIP` before checking Supabase environment variables or contacting any service. A skip is **not** a passing authenticated integration run. Do not work around this by supplying hosted Supabase credentials or by pointing the test at a shared network/remote stack; the harness intentionally permits loopback-only endpoints.

Termux can still run the independent checks:

```sh
npm run test:local-safety
npm run test:postgres
```

Run the full authenticated integration procedure below on a supported Linux, macOS or Windows environment with Docker and the local Supabase CLI.

## Local-only procedure

1. Confirm the current repository and branch. Review the Supabase CLI status and ensure it describes the local stack, not a linked remote project.
2. Start the local stack:

   ```sh
   npx supabase start
   ```

3. Reset only the disposable local database and apply the repository migrations:

   ```sh
   npx supabase db reset --local
   ```

   This destroys data in the local database. Do not proceed if the project contains anything you need to keep.

4. Set local-only environment values in your shell. Retrieve keys from the local CLI output; do not put keys in source control or chat:

   ```sh
   export NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
   export NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY='<local publishable key>'
   export LOCAL_SUPABASE_SERVICE_ROLE_KEY='<local service role key>'
   export APP_URL=http://localhost:3000
   export MAILPIT_URL=http://127.0.0.1:54324
   ```

5. Run the isolated endpoint safety tests and verify the migration/schema harness before starting the application:

   ```sh
   npm run test:local-safety
   npm run test:postgres
   ```

6. Build and start the app in production mode in one terminal:

   ```sh
   npm run build
   npm run start
   ```

7. In another terminal, export the same local-only variables and run the authenticated suite:

   ```sh
   npm run test:local-auth
   ```

   This runs the local Auth flow, media integration, production-route checks and browser preview regression suite. It may take several minutes because it verifies an expiring Storage URL.

8. Inspect the output and local Supabase/Storage logs. A passing test run must not report any cleanup failure. Check that the local bucket limit was restored and that no test media objects or metadata remain. The media suite restores the synthetic site's original draft snapshot.

9. Stop the local stack when finished:

   ```sh
   npx supabase stop
   ```

## Coverage added

The authenticated media suite checks:

- owner upload, list and individual asset URL resolution;
- private signed URL byte access, expected expiry and expired-token denial;
- rejection of public-object URL access;
- cross-site API, metadata and Storage isolation;
- same-site, foreign-site and nonexistent asset references in saved drafts;
- image replacement, active-reference deletion protection, and physical object plus metadata deletion;
- direct authenticated Storage API and PostgREST metadata deletion are denied, including for an asset referenced by the saved draft;
- deletion preparation serializes with draft saves, hides pending assets, and finalizes metadata only after Storage API removal;
- a real concurrent save-versus-delete race produces only the safe save-wins/delete-conflicts or delete-wins/save-rejects outcome;
- upload failure cleanup and no orphaned object;
- visible cleanup failures, preserving metadata if Storage object removal fails;
- unauthenticated access rejection.

Unit tests also verify that media deletion never removes metadata before Storage confirms object removal.

## What this procedure does not do

It does not contact hosted Supabase, deploy the application, modify hosted resources, trigger GitHub Actions, or verify a real hosted environment. A successful local run is evidence for local integration behavior only.
