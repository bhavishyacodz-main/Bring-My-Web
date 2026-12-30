# Template maintenance

ClassLink is the only design open for creation. Its internal ID is `tpl_skillbridge_education_v1`. Keep the `classlink-` slug prefix so older SkillBridge sites keep their own editor. Both designs use the existing education billing and trial identity.

## Retiring a design

1. Remove its ID from `src/features/templates/launch.ts`. The gallery, public preview and creation handler use this list.
2. Block new inserts in a new migration, using `20261230085405_retire_legacy_site_creation.sql` as the example. Keep existing registry entries, schemas, renderers, editors, dashboard routes and renewal plans when sites still depend on them.
3. Run `node tests/legacy-retirement.postgres.mjs` and `npm run check:all`. Confirm old websites still open and retries return the original draft. Check a new account cannot create retired designs.
4. For a rollback of this retirement alone, remove only the `sites_block_retired_creation` trigger on `public.sites` in a reviewed follow-up migration. Keep the gallery restricted.

## Adding a newly approved design

1. Choose a unique package ID and slug. A supplied HTML file is design input. Convert editable fields to a versioned schema and default document under `src/features/templates/packages/`. Avoid executing arbitrary uploaded scripts.
2. Register the package in `template-registry.ts`, implement the preview, editor, published renderer and validation, and route dashboard data by authenticated owner and site ID. Keep previews read-only.
3. Register matching versions, starter data, approved prices and limits in a new migration. Check owner isolation with two accounts and ensure trial eligibility and paid publishing match the plan.
4. Add the ID to the launch list only after approval. Update gallery, preview, plan and creation tests. Check phone and desktop layouts, image uploads, trial publication, expired access, checkout cancellation and retry, and signed webhook fulfillment.
5. Apply only missing migrations after comparing hosted history with Git. Deploy the reviewed commit and verify the public URL, creation, renewals and existing published links.
