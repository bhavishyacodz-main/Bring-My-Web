# Template-First Site Creation Architecture

## Current implementation

BringMyWeb uses a template-first customer journey. A user browses the published catalogue, opens a renderer-backed preview, chooses a template, enters a site name and explicitly creates a draft. There is no implicit blank-site fallback.

The first customer-facing packages are BioStudio (`tpl_biostudio_v1`, `bio-studio`, version `1.0.0`) and SkillBridge Education (`tpl_skillbridge_education_v1`, `skillbridge-education`, version `1.0.0`). Both are marked `published` in the application registry. Migration `20261220210000_publish_initial_customer_templates.sql` seeds their immutable validation schemas and authoritative starter documents into PostgreSQL and publishes the matching database registry rows.

The migration is committed but has **not** been applied to hosted Supabase. This document describes the code and local verification contract; it is not authorization to deploy or apply a hosted migration.

## Customer journey and route boundaries

1. The authenticated workspace links to `/templates`.
2. The catalogue exposes only published packages through a safe metadata projection. Search and category filters are read-only.
3. `/templates/[templateSlug]` resolves only a published package and renders its preview. Unknown or unpublished slugs return 404.
4. The user explicitly submits the creation form. The browser sends `POST /api/sites` with only `templateId` and `name`.
5. The API rejects cross-origin requests, requires a cookie-backed authenticated user, bounds and validates the JSON request, and delegates to the server-only creation service.
6. The service resolves the exact published application package, validates its bundled starter document, derives a unique slug and calls the database `create_site_draft` RPC with the expected template and document-schema versions.
7. PostgreSQL independently checks the published registry row and exact expected versions, then inserts a new owner-scoped draft using the authoritative database starter document. The response is accepted only when its identity and version metadata match the request.

Browsing and previewing do not create site rows. Only the explicit authenticated create action writes a draft.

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

The site-creation RPC is `public.create_site_draft(text, text, text, text, integer)`. Its security-definer boundary checks `auth.uid()`, validates parameters, verifies publication and exact versions, and inserts the authoritative starter snapshot. Direct browser table writes remain restricted; subsequent draft changes use the versioned save RPC and owner-scoped API.

## Security and ownership

- The API checks same-origin requests before authentication or persistence.
- The server derives the owner from the verified Supabase session. The request cannot supply an owner ID, document, slug or template version.
- The database independently derives `auth.uid()`; RLS and RPC grants enforce owner-scoped access.
- The application and database both fail closed for unknown, unpublished or version-mismatched templates.
- Unique slug constraints remain the final concurrency guard. Expected conflicts are returned as safe user-facing errors; raw database errors are not exposed.
- No service-role credential is used by the application request path. The disposable integration harness may use the local-only service-role key to inspect fixtures and assert ownership.
- Catalogue and preview routes are read-only. Media, publishing, domains, billing and deletion remain separate workflows.

## Verification coverage

The repository has three complementary layers:

1. **Unit tests:** package identity and validation, safe catalogue projection/filtering, unpublished fail-closed behavior, and the application creation-service contract.
2. **Disposable PostgreSQL contract tests:** `npm run test:postgres` runs the PGlite template/schema/RPC contract harness and the separate site-media policy harness. The template harness applies the relevant site/template migration subset and checks both packages, exact immutable schema/starter seeds, trusted creation RPCs, versions, grants and rejection paths. The media migration has its own focused PGlite harness; these are separate isolated databases, not a single complete migration-chain replay.
3. **Real local Supabase/Auth integration:** `npm run test:local-auth` starts against a disposable local Supabase stack in CI. It verifies GoTrue signup/PKCE, then checks both authoritative registry rows and submits the actual same-origin `POST /api/sites` route for BioStudio and SkillBridge. It verifies the authenticated owner, exact version metadata, revision zero and full initial starter snapshot for each created site before exercising draft writes, ownership isolation and editor access.

The verification workflow contains `npm run test:postgres` in its read-only verification job and `npm run test:local-auth` against its disposable local Supabase stack. Its trigger is currently `workflow_dispatch` only so branch commits do not start Actions while execution is unauthorized. Test execution must be reported from an actual run and must not be inferred from the presence of test code.

## Delivery and operational gates

- Keep all source and test changes on `rebuild/clean-slate`.
- Apply the reviewed migration to an intended database before deploying the application code that marks the packages published.
- Verify both authoritative registry rows and authenticated creation against the exact package versions in that environment before directing customer traffic.
- Hosted Supabase migrations, deployments, Render configuration, Auto-Deploy settings and Production `main` are outside this document's implementation scope and require separate explicit authorization.

## Explicit non-goals

- No blank-site creation path, user-authored template marketplace or database-admin template editor.
- No arbitrary HTML/JavaScript execution.
- No automatic template upgrades to existing customer drafts.
- No publishing, custom-domain, billing or media-upload behavior bundled into site creation.
- No AI Assist UI, provider, model dependency or AI workflow.

## Legacy editor reference

The template-first catalogue and preview are the entry point to the editor experience recovered from the previous `work/unified-activation` branch. Editing modes and capabilities must be represented honestly by each package's capability contract; the migration of a renderer does not imply full legacy editor parity. See [Visual Editor Parity Architecture](visual-editor-parity-architecture.md) and [Legacy Branch Integration Audit](legacy-branch-integration-audit.md).
