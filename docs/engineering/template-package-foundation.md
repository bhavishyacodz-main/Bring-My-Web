# Trusted Template Package Foundation

## Scope

Phase 1 of the clean-slate template-first flow establishes trusted, versioned package contracts and migrates the two launch templates from the legacy unified branch. Both packages have now passed their release review and are published in the application registry; a reviewed database migration seeds their authoritative schemas and starter documents. This foundation does not create customer sites by itself. Both launch renderers and their internal catalogue/preview adapter have passed mounted Chromium acceptance.

Implementation branch: `bhavishyacodz-main/Bring-My-Web` / `rebuild/clean-slate`.

Source repository: `black-jee/bringmyweb-backup`, branch `work/unified-activation`, tree `df3ae0d94f3dc206c12d376768836899f4210112`.

## Migrated packages

| Package | Stable ID | Version | Legacy schema blob | Legacy starter blob |
|---|---|---:|---|---|
| BioStudio | `tpl_biostudio_v1` | 1.0.0 | `97084aefd48a411930eb658d84bb5ab63737b433` | `882d54d73802315a63187c02e926c367cc787be1` |
| SkillBridge Education | `tpl_skillbridge_education_v1` | 1.0.0 | `1519f09050e85f90cdbc8e2fdaa7266a38b556cd` | `e539d25f11cb23693ec32a2de7dae01e262b8ebf` |

The original JSON schemas and default documents are preserved byte-for-byte under `src/features/templates/packages/<slug>/v1/`. The source design palettes and style/layout choices are migrated into `design-presets.ts`.

The original BioStudio and SkillBridge Education renderer JSX, package CSS, design presets and sample-preview support have been ported into the versioned package folders. The renderers are connected through template-renderers.tsx; catalogue-only sample content is created in memory and is never a draft persistence input. Both packages retain their upstream active source status. Customer publication is managed separately by the application manifest and authoritative PostgreSQL registries.

## Contracts and registry

- `template-types.ts` defines JSON-only documents, editor modes, package identity, schema version, source provenance and mode readiness.
- `template-registry.ts` registers exactly the two approved launch packages. It resolves only exact package IDs or known slugs; no user-supplied module paths or dynamic imports are accepted.
- Bundled schema, default document and manifest identities are checked together at module initialization.
- Package data is recursively frozen; callers receive a deep JSON clone when starting a new draft.
- All four editor modes are represented in the product contract. Easy and Simple are schema-backed; Advanced is planned; Professional is limited by the source package capability contract. This does not claim those modes are already implemented in the new app.
- `validate-template-document.ts` checks root/site/section structure, section identity and uniqueness, allowed section types, required and singleton sections, package-specific section props, JSON-only metadata and unknown fields.
- `tests/templates.test.ts` covers the two exact packages, starter validation, ID/slug resolution, defensive cloning, unknown packages/sections, duplicate IDs, required sections and rejected extra fields.

## Renderer migration

- BioStudio: original Template.jsx, styles.css, design-presets.js and whatsapp.js were copied from the unified branch; only the shared link and sample-image imports were adapted to the clean-slate runtime.
- SkillBridge Education: original Template.jsx, styles.css, reconstructed.css and design-presets.js were copied. The default launch document's complete set of 14 enabled/disabled sections is rendered by the migrated component, including responsive section variants, navigation, pricing, FAQ, admission enquiry and contact details.
- The original sample-preview helper and six curated SVG fallback assets were migrated. Sample content is explicitly catalogue-only and is not used to create or mutate customer drafts.
- template-renderers.tsx resolves only the two registered package IDs/slugs and fails closed for unknown IDs. tests/template-renderers.test.tsx exercises server-rendered output for both packages.
- The optional legacy universal_form section was not present in the SkillBridge launch document. A local preview-only compatibility component exists for that optional type; the legacy shared form-library submission integration is not claimed as migrated.
- These are template renderer migrations, not the unified visual editor migration. BioStudio's old customization panels and SkillBridge's full stack tools are not yet wired into the new editor workspace. No editing toolbar or editor parity claim is made by this tranche.

## Development-only preview routes

- `/dev/template-previews` lists the registered packages for local visual review, and `/dev/template-previews/[templateId]` renders a read-only package preview using the same migrated React renderer.
- Both routes call `notFound()` unless `NODE_ENV=development`. They are not a customer-facing catalogue and do not make unpublished packages selectable for site creation.
- Preview rendering uses the immutable bundled default document and in-memory catalogue sample content only; no draft, site row, media upload or publication action is performed.
- Workflow 50481292193 passed route-level TypeScript/build verification and mounted Chromium acceptance on exact commit 20362c71b2f0583d51901d1c418da7bb9fdbd87e. The browser suite mounted the internal catalogue and both package previews, exercised the shared editor mode controls, Advanced section layers and mobile preview, confirmed no draft-save control or site mutation requests, and verified unknown IDs fail closed. A separate production-mode check confirmed both development-only routes return 404.

## Publication and creation gate

BioStudio and SkillBridge Education are the two approved launch packages. Their application manifests are `published`. Migration `20261220210000_publish_initial_customer_templates.sql` seeds the exact immutable validation schemas and starter documents into the privileged PostgreSQL registries, then publishes both database rows. The customer catalogue exposes only safe manifest metadata; PostgreSQL remains authoritative for creation eligibility and initial snapshots.

The package foundation itself supplies trusted definitions, schemas, defaults and renderers. The wider site-creation flow is implemented separately: an explicit authenticated customer action posts to `/api/sites`, the server validates the selected application package and expected versions, and the database RPC inserts a draft using its authoritative registry snapshot. Catalogue browsing and preview remain read-only.

Rollout order is database migration first, then application deployment. Verify both registry rows and authenticated creation against exact versions before directing customer traffic. This repository change set has not applied the migration to hosted Supabase or deployed the application.

## Verification status

### Historical renderer acceptance

The following records are historical results, not verification of the current publication-hardening commit:

- Workflow `50481292193` completed on commit `20362c71b2f0583d51901d1c418da7bb9fdbd87e` on 2026-12-19. It covered the development-only renderer catalogue/previews, editor mode controls, Advanced layers, mobile preview, no preview-triggered site writes and production-mode 404 behavior.
- Earlier workflow records `50407273840`, `50409150950`, `50409337416`, `50408572292` and `50408680752` describe prior implementation stages. Their results do not prove the current customer publication, API integration or current-tip workflow changes.

### Current publication-hardening coverage

The repository now contains:
- Unit coverage for both published packages, safe catalogue metadata and the application creation service.
- `npm run test:postgres`, which runs the template/schema/RPC PGlite contract harness plus the separate site-media PGlite harness.
- A real disposable local Supabase/Auth integration that verifies both database publication rows and both immutable schema rows, submits same-origin authenticated `POST /api/sites` requests for both packages, and checks owner, exact versions, revision and complete initial starter snapshots.
- A verification workflow step that invokes `npm run test:postgres`, plus the existing disposable local Supabase job that runs `npm run test:local-auth`.

These additions are test wiring and coverage, not test results. The current publication-hardening changes have not been validated by an intentional test run. The workflow is manual-only until explicitly authorized. The PGlite template contract harness applies the relevant site/template migration subset; the site-media migration is covered by its own isolated PGlite harness rather than being applied in that template-contract database.

## Explicit exclusions

- No AI Assist UI, provider, model dependency, prompt or AI workflow.
- The release migration seeds the two approved template/schema registry records; it does not itself create customer sites or mutate existing drafts. Customer creation is handled by the separate authenticated site-creation API and database RPC. Apply the migration only through the normal reviewed process in each explicitly approved environment.
- No legacy repository changes, Production `main`, hosted Supabase, secrets, deployments, payments or customer data changes.


## Customer-facing catalogue and preview contract

The customer routes are deliberately publication-gated:
- `/templates` reads only `listPublishedTemplates()` through a server-only catalogue service. Search and category filters operate on the safe public manifest projection; source provenance, schema internals and starter document snapshots are not exposed in card metadata.
- `/templates/[templateSlug]` resolves only a currently published package. Unknown and unpublished slugs return 404. Its responsive preview is renderer-backed and read-only; the page presents site creation as a separate, explicit authenticated action, not as a side effect of previewing.
- The authenticated workspace links to the catalogue. Browsing and preview remain read-only; only the explicit authenticated create action creates a site row. The API and database RPC preserve the exact template/schema versions and initial starter snapshot.
- BioStudio and SkillBridge Education are the two published launch packages. Their customer preview routes are renderer-backed and read-only; only the explicit authenticated create action can create a draft.
- Unit and mounted Chromium acceptance cover publication filtering, safe metadata projection, search/category behavior, published customer preview rendering, and the absence of site mutation requests during browsing. AI remains excluded.
