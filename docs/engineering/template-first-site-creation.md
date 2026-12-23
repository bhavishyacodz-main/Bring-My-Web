# Template-First Site Creation Architecture

## Current implementation

BringMyWeb uses a template-first customer journey. A user browses the published catalogue, opens a renderer-backed preview, chooses a template, enters a site name and explicitly creates a draft. There is no implicit blank-site fallback.

The customer-facing catalogue includes BioStudio, SkillBridge Education and Gym Membership Manager. Each package has a stable canonical manifest ID; package versions and display names do not change the account's website or trial identity. Migration `20261220210000_publish_initial_customer_templates.sql` seeds their immutable validation schemas and authoritative starter documents into PostgreSQL and publishes the matching database registry rows.

The migration is committed but has **not** been applied to hosted Supabase. This document describes the code and local verification contract; it is not authorization to deploy or apply a hosted migration.

## Customer journey and route boundaries

1. The authenticated workspace links to `/templates`.
2. The catalogue exposes only published packages through a safe metadata projection. Search and category filters are read-only.
3. `/templates/[templateSlug]` resolves only a published package and renders its preview. Unknown or unpublished slugs return 404.
4. The user explicitly submits the creation form. The browser sends `POST /api/sites` with `templateId`, `name` and a stable idempotency `requestKey`.
5. The API rejects cross-origin requests, requires a cookie-backed authenticated user, bounds and validates the JSON request, and delegates to the server-only creation service.
6. The service resolves the exact published application package, validates its bundled starter document, derives a unique slug and calls `create_site_draft_idempotent` with the expected template and document-schema versions.
7. PostgreSQL independently checks the published registry row and exact expected versions, then inserts a new owner-scoped draft using the authoritative database starter document. A database trigger permits only one website per owner and canonical template ID; a duplicate request resolves to the existing website. The response is accepted only when its identity and version metadata match the request.

Browsing and previewing do not create site rows. Only the explicit authenticated create action writes a draft. Draft creation and editing are free; there is no account-wide draft count cap. The one-site-per-template rule is the account's creation boundary.

## Trusted package and catalogue contract

- Package definitions, schemas, default documents and renderer mappings are version-controlled application code, not user-editable database definitions.
- Each package has a stable ID and slug, immutable package version, document-schema version, publication status and safe display metadata.
- The customer catalogue returns a narrow public summary; source provenance, internal schema definitions and starter document snapshots are not exposed as card metadata.
- IDs and slugs resolve only through the trusted registry. User input cannot select arbitrary modules, component names, import paths or executable markup.
- Package data is recursively frozen. New drafts receive a database-owned snapshot rather than a pointer to mutable catalogue data.
- The renderer uses reviewed React components and structured JSON documents. The validator rejects unknown document fields/sections, duplicate IDs, missing required sections, invalid props and unsafe URL forms.
- Existing customer drafts remain bound to their stored template and schema versions. Publishing a new version must not silently rewrite existing documents.

## Persistence and database authority

The `public.sites` table stores owner, name, slug, status, `template_id`, `template_version`, `content_schema_version`, `draft_content` and optimistic-concurrency `revision`.

The privileged `public.site_template_registry` owns publication state and the authoritative starter document. The immutable `public.site_template_schema_registry` is keyed by template ID, package version and document-schema version. Customer roles cannot read or mutate either registry. The authenticated creation RPC accepts expected version identifiers, not caller-supplied starter JSON, and checks the registry row under a share lock before insertion.

The site-creation RPC is `public.create_site_draft_idempotent(text, text, text, text, integer, uuid)`, which delegates to `public.create_site_draft(text, text, text, text, integer)`. Its security-definer boundary checks `auth.uid()`, validates parameters, verifies publication and exact versions, and inserts the authoritative starter snapshot. Direct browser table writes remain restricted; subsequent draft changes use the versioned save RPC and owner-scoped API.

## Security and ownership

- The API checks same-origin requests before authentication or persistence.
- The server derives the owner from the verified Supabase session. The request cannot supply an owner ID, document, slug or template version.
- The database independently derives `auth.uid()`; RLS and RPC grants enforce owner-scoped access.
- The application and database both fail closed for unknown, unpublished or version-mismatched templates.
- Unique slug constraints remain the final address guard. Owner/template advisory locks and a database trigger prevent concurrent duplicate websites. Expected conflicts return the existing website; raw database errors are not exposed.
- No service-role credential is used by the application request path. The disposable integration harness may use the local-only service-role key to inspect fixtures and assert ownership.
- Catalogue and preview routes are read-only. Media, publishing, domains, billing and deletion remain separate workflows.

## Verification coverage

The repository has complementary unit, disposable PostgreSQL and local integration layers:

1. **Unit tests:** package identity and validation, safe catalogue projection/filtering, unpublished fail-closed behavior, and the application creation-service contract.
2. **Disposable PostgreSQL contract tests:** `npm run test:postgres` runs the PGlite template/schema/RPC contract harness and the separate site-media policy harness. The template harness applies the relevant site/template migration subset and checks package schemas, trusted creation RPCs, versions, grants and rejection paths. The full-migration billing contract and `tests/per-template-trials.postgres.mjs` cover independent 24-hour trials, duplicate-site enforcement, activation atomicity, retries, expiry, paid conversion and RLS. The media migration has its own focused PGlite harness. These contracts use separate isolated databases; the full-migration trial contract replays the complete migration chain.
3. **Real local Supabase/Auth integration:** `npm run test:local-auth` starts against a disposable local Supabase stack in CI. It verifies GoTrue signup/PKCE, then checks all three authoritative registry rows and submits the actual same-origin `POST /api/sites` route for BioStudio, SkillBridge and Gym. It verifies the authenticated owner, exact version metadata, revision zero and full initial starter snapshot for each created site before exercising draft writes, ownership isolation and editor access.

The verification workflow contains `npm run test:postgres` in its read-only verification job and `npm run test:local-auth` against its disposable local Supabase stack. Its trigger is currently `workflow_dispatch` only so branch commits do not start Actions while execution is unauthorized. Test execution must be reported from an actual run and must not be inferred from the presence of test code.

## Delivery and operational gates

- Keep this implementation on `work/unified-studio-replacement` and keep `main` untouched.
- Apply the reviewed migration to an intended database before deploying the application code that marks the packages published.
- Verify all three authoritative registry rows and authenticated creation against the exact package versions in that environment before directing customer traffic.
- Hosted Supabase migrations, deployments, Render configuration, Auto-Deploy settings and Production `main` are outside this document's implementation scope and require separate explicit authorization.

## Explicit non-goals

- No blank-site creation path, user-authored template marketplace or database-admin template editor.
- No arbitrary HTML/JavaScript execution.
- No automatic template upgrades to existing customer drafts.
- No publishing, custom-domain, billing or media-upload behavior bundled into site creation.
- No AI Assist UI, provider, model dependency or AI workflow.

## Per-template trial and website identity

- Each authenticated account may create one website for each canonical template ID. There is no account-wide draft cap; introducing another published template makes another website slot available automatically.
- Each owner/template pair has one immutable lifetime trial redemption. The first successful public publication creates a 24-hour entitlement in the same transaction as the publication snapshot. Draft creation, editing and preview never start the clock.
- A trial redemption stores the canonical template ID and deliberately has no foreign key to the website row. A website purge must remove site-scoped entitlements and business records according to the deletion policy while retaining the lifetime redemption.
- The migration records pre-existing duplicate owner/template pairs in the site_template_identity_conflicts table; it does not delete or merge them. New duplicate creation is blocked and the customer gallery opens an existing website.
- A verified paid entitlement purchased during a trial starts after the trial's current expiry. A direct paid first publication leaves trial redemption history untouched but records the first-publication source separately; it cannot be used to reset eligibility through unpublishing or website recreation.
- See the Per-template free trials architecture note for the full entitlement and expiry contract.

## Legacy editor reference

The template-first catalogue and preview are the entry point to the editor experience recovered from the previous `work/unified-activation` branch. Editing modes and capabilities must be represented honestly by each package's capability contract; the migration of a renderer does not imply full legacy editor parity. See [Visual Editor Parity Architecture](visual-editor-parity-architecture.md) and [Legacy Branch Integration Audit](legacy-branch-integration-audit.md).
