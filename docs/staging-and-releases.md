# BringMyWeb staging and releases

Use `perfection-started-0.1` for testing and `editing-plus-web-betterment` for approved production releases. Check the actual hosting service and branch before any deployment. A branch alone does not isolate data.

## Staging database

Use [BMW-Staging](https://supabase.com/dashboard/project/gybhwscrnbzalhrgvgqi) in London for tests. Keep Bmw production (`noclvtkwkgyxatfjokra`) and legacy Testing001 separate. Use synthetic test accounts and uploads only.

The baseline from commit `ad8a0b0` contains 170 repository migrations through `20261229235543`. Staging records six grouped migrations named `bmw_staging_baseline_<first>_to_<last>` and a staging-only privilege correction named `bmw_staging_match_existing_bmw_role_grants`. Production records individual versions. **Do not run a blanket db push or replay the baseline.** Check the actual histories and apply only new reviewed files, one at a time. Record each source version in the migration name if the tool assigns its own timestamp. Never transfer staging data or credentials to production.

The initial comparison found broader fresh-install grants on 72 functions and 13 table/role pairs. The correction revoked only the extra privileges. On a future rebuild compare grants again. Staging retains the repository billing readiness check for the presence of the legacy order replacement function. Production also has a separate `rls_auto_enable` helper absent from staging. Explicitly enable RLS and test policies on every new exposed table. Local bootstrap tests simulate Supabase system tables and cannot verify hosted provider settings.

## Connect a separate staging app

Set the following environment variables on a separate staging service before building. Replace each placeholder. Keep actual credentials in the hosting secret store or an ignored local .env.local file.

```dotenv
BMW_ENVIRONMENT=staging
BMW_STAGING_PROJECT_REF=gybhwscrnbzalhrgvgqi
NEXT_PUBLIC_SUPABASE_URL=https://gybhwscrnbzalhrgvgqi.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<staging-publishable-key>
SUPABASE_SERVICE_ROLE_KEY=<staging-server-key>
APP_URL=<staging-origin>
NEXT_PUBLIC_APP_URL=<staging-origin>
RAZORPAY_MODE=test
BILLING_LIVE_COMMERCIAL_APPROVED=false
RAZORPAY_KEY_ID=<test-key-id>
RAZORPAY_KEY_SECRET=<test-key-secret>
RAZORPAY_WEBHOOK_SECRET=<separate-test-webhook-secret>
CRON_SECRET=<independent-random-secret>
BRINGMYWEB_OWNER_USER_IDS=<staging-owner-uuid>
```

For local work use http://localhost:3000 for both app URLs. Add the staging origin and its /auth/callback to the staging Auth settings. Add `https://gybhwscrnbzalhrgvgqi.supabase.co/auth/v1/callback` to the Google OAuth client and enable Google in staging Auth. Configure the Before User Created hook to use `public.hook_bringmyweb_google_only_signup` and verify that other signup methods are rejected. After signing in, copy the verified staging owner UUID from Auth to the server setting and complete authenticator enrollment. Use the staging origin plus /api/billing/razorpay/webhook for Test events only.

The startup check validates the declared environment, project URL and payment mode. It cannot verify secret ownership, Google settings or webhook delivery. Unlabelled local services retain legacy behaviour. A hosted development branch identified by RENDER_GIT_BRANCH or VERCEL_GIT_COMMIT_REF requires explicit staging configuration.

## Each release

1. Add new migration files for schema changes. Keep prior migrations intact. Run `npm run test:staging` and `npm run check:all` locally.
2. Apply pending migrations to staging first. Test login, editor, uploads, publishing, cancellation and retry, Test payment and site access. Check a second account cannot read the first site's enquiries. Confirm Test payments do not create affiliate earnings.
3. Fetch the current production branch and run `npm run release:plan` from the candidate commit. This lists committed Git differences only. Compare with the actual production migration history. Version 20261229235543 was already applied to Bmw before these branches were merged.
4. Confirm a restorable backup, record the last good app commit and review compatibility with existing clients. With release approval, apply only missing backward-compatible changes to production. Defer destructive schema changes to a separate reviewed release.
5. Merge the tested commit, deploy using production settings and run smoke checks. Production settings use BMW_ENVIRONMENT=production, Bmw credentials and Live payment keys. Keep test users, uploads and credentials in staging.
6. If verification fails, stop rollout, restore the prior compatible application and assess a corrective migration. Never reset the production database to undo an app release.
