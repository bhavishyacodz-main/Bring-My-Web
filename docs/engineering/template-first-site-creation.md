# Template-First Site Creation Architecture

## Decision

BringMyWeb uses a template-first creation journey. A user must browse or search the available template catalogue, inspect a template preview, select a template, and then create a site from that selection. There is no implicit blank-site fallback and no default `starter` template inferred from test fixtures.

This document defines the architecture and delivery sequence. It does not enable customer-facing creation or write to the database yet.

## User journey

1. From the authenticated workspace, the user opens the template catalogue.
2. The catalogue presents published templates with category, concise description, preview imagery, and supported capabilities.
3. The user can search/filter and open a detail/preview page. Preview is read-only and does not create a site.
4. The user explicitly chooses a template and supplies a site name. The application derives and validates a URL slug, showing a clear conflict path if the owner already uses it.
5. The server revalidates the selected template and its current published version, validates the submitted site name/slug, and creates a draft owned by the authenticated user.
6. The user is redirected to the new site's editor/workspace route. Creation is complete only after the database confirms the insert.

No template selection is persisted as a site until the explicit create action.

## Architectural boundaries

### Template catalogue (read-only product content)

- Template definitions live in version-controlled application code initially; they are not user-editable database rows.
- Each definition has a stable, URL-safe `id`, explicit version, publication state, category/tags, display metadata, preview asset references, and a typed default content document.
- Keep catalogue metadata separate from the editable content document and from rendering components.
- Expose a server-side catalogue service that returns only published definitions. The UI consumes a narrow catalogue view model, not raw registry objects.
- Preview rendering uses the same template renderer as a user's draft, but receives immutable template defaults and runs in read-only mode.
- Never use arbitrary user-provided component names, import paths, HTML, or executable code to select a template. Resolve IDs through the trusted registry.

### Template content contract

- Define a versioned discriminated content schema per template family using Zod (or the repository's established runtime validator).
- Validate registry defaults in tests and validate submitted user edits on the server at every write boundary.
- Store content as structured JSON data, not executable markup. Render through trusted, reviewed React components.
- Keep shared document primitives (sections, navigation, theme tokens, media references) distinct from template-specific configuration where practical.
- Unknown template IDs, unsupported versions, malformed content, and unpublished templates fail closed with a safe user-facing error.

### Site creation service (write boundary)

- Server Action/API calls the existing `requireUser()` boundary; never trust a client-supplied owner ID.
- Resolve the chosen template ID against the published registry on the server. Client catalogue state is not authoritative.
- Validate and normalize the name and slug on the server. Database uniqueness remains the final concurrency guard.
- Build a fresh, user-owned initial content document from the selected template's validated defaults. Do not store a pointer that causes future template updates to mutate existing sites.
- Insert with the verified user's ID using the cookie-backed public Supabase client. RLS remains authoritative; do not use a service-role key.
- Return only the created site's safe summary. Map expected unique-slug conflicts to a recoverable form error; do not expose raw database errors.
- Protect against duplicate submissions with a request/idempotency key if the UI/network retry model requires it. A retry must not create duplicate sites.
- Log structured operational metadata without logging user content, credentials, or secrets.

## Versioning and persistence

The current `public.sites` table already contains `template_id` and `draft_content`. It does not yet persist a template version. Before enabling creation, add a reviewed local migration for a non-null `template_version` (with a safe backfill for existing synthetic rows) or an equivalently explicit immutable source-version field. The choice must be reflected in generated types and tests.

On creation, persist:
- stable `template_id`;
- exact `template_version` used;
- a complete initial `draft_content` snapshot, including any schema/content version needed to interpret it;
- owner, name, slug, draft status, and timestamps.

Existing sites must remain renderable when a template is retired or a newer version is published. Keep old renderer/schema versions available for migration or compatibility, or provide an explicit, tested content-upgrade path. Never silently re-render a customer's saved content from the latest template defaults.

## Security and ownership

- RLS on `sites` continues to enforce owner-only select/insert/update/delete.
- The server derives `user_id` from `requireUser()`; the browser cannot choose another owner.
- Template catalogue and preview endpoints expose published public metadata only. Internal drafts and unpublished templates are not returned.
- Validate all route IDs and content. Escape/render text safely and constrain links/media references to supported safe forms.
- Preview and catalogue reads do not need elevated credentials.
- A template is content/design provenance, not a permission boundary or shared editable record.

## Proposed code layout

```text
src/features/templates/
  template-types.ts          # catalogue and definition contracts
  template-registry.ts       # trusted, versioned definitions
  template-schemas.ts        # runtime validation by template family/version
  template-view-model.ts     # safe catalogue/detail projections
src/server/templates/
  list-published-templates.ts
  get-published-template.ts
src/features/sites/
  create-site-schema.ts      # name, slug, template selection input
  create-site-action.ts      # authenticated server action boundary
src/server/sites/
  create-site-from-template.ts
src/app/templates/
  page.tsx                   # searchable/filterable catalogue
  [templateId]/page.tsx      # read-only preview/detail
src/app/dashboard/
  page.tsx                   # workspace entry point to catalogue
```

Keep route components thin. The registry and server services own domain decisions; React components own presentation. Do not add a generic plugin system or database-managed template builder for the first catalogue.

## Delivery plan and gates

### Phase 1 — catalogue contract and content foundation
- Define the typed/versioned registry contract and publish the two reviewed launch packages (BioStudio and SkillBridge Education) only after their product content, preview rendering and database validation contracts are approved.
- Add schema validation and registry integrity tests.
- Add read-only catalogue and preview routes.
- Verify no site rows are written by browsing or previewing.

### Phase 2 — persistence compatibility
- Add `template_version` through declarative schema and a generated/reviewed migration.
- Review migration SQL, reset a clean disposable local Supabase stack, run the full RLS suite and advisors.
- Regenerate and verify database types.
- Confirm existing workspace listing remains compatible.

### Phase 3 — creation
- Implement server-side selection revalidation, name/slug validation, content snapshot generation, owner-scoped insert, conflict handling, and duplicate-submit protection.
- Add unit tests for registry, schema validation, slug normalization/conflicts, snapshot immutability, retired templates, and invalid submissions.
- Add local Auth integration for authenticated creation, workspace listing, and a second-user isolation check.
- Verify all changes only on `rebuild/clean-slate`; never use hosted Supabase or Production.

### Phase 4 — editor handoff
- Route to an authenticated editor using the saved content snapshot and persisted template version.
- Keep editing, media, domains, publishing, quotas, and deletion as separately scoped workflows.

## Explicit non-goals for the first release

- No blank-draft creation path.
- No user-authored templates, template marketplace, paid template entitlements, or database-admin template editor.
- No arbitrary HTML/JS execution.
- No automatic template upgrades to existing sites.
- No publishing, custom-domain, billing, or media-upload behavior bundled into site creation.

## Acceptance criteria

- A user cannot create a site without choosing a published template.
- A client cannot forge a template definition, owner ID, content snapshot, or template version.
- The created site is owned by the authenticated user and visible only to that owner under RLS.
- The saved initial content is an independent snapshot and remains stable if the catalogue definition changes.
- The exact template version is persisted and recoverable.
- Duplicate requests and slug collisions do not create unintended duplicate sites.
- Catalogue browsing and preview are read-only.
- CI and disposable local Auth/database integration pass; Production `main` and hosted Supabase remain untouched.


## Legacy editor reference

The template-first catalogue and preview are the entry point to the multi-mode editor experience recovered from the previous `work/unified-activation` branch. The editor must preserve the Easy, Simple, Advanced Visual and Professional editing modes where the selected package supports them. See [Visual Editor Parity Architecture](visual-editor-parity-architecture.md) and [Legacy Branch Integration Audit](legacy-branch-integration-audit.md). AI Assist remains excluded.
