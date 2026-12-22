# Legacy Branch Integration Audit — 2026-12-19

## Purpose and scope

This is a read-only source audit of the legacy BringMyWeb repository branches selected by the owner as functional references. It informs the clean-slate rebuild; it does not authorize copying whole branches, merging legacy histories, activating hosted systems, or changing the old repository.

## Repository and branch map

The source references live in a different repository from the clean-slate implementation:

- Legacy source repository: `black-jee/bringmyweb-backup`.
- Primary product/editor reference: `work/unified-activation`.
- Custom website generation and delivery reference: `work/forge-live-studio-20261216`.
- AI support branch: `work/assist-consolidated-preview-20261214` — explicitly excluded from current implementation.
- Domain management and automation reference: `work/domain-consolidated-review-20261214`.
- New implementation repository: `bhavishyacodz-main/Bring-My-Web`, branch `rebuild/clean-slate`.
- New repository `main` is Production and remains untouched.

The four named legacy branches were confirmed to exist in the legacy repository. The clean-slate repository contains `rebuild/clean-slate` and `main`; it does not contain the legacy reference branches.

## Unified product/editor findings

Read-only files inspected on `work/unified-activation`:

- `AGENTS.md`
- `docs/release/unified-activation/OPERATING-RULES.md`
- `docs/release/unified-activation/REGISTER.json`
- `bible.md`
- `src/site-studio/SiteStudioApp.jsx`
- `src/site-studio/SiteStudioWorkspace.jsx`
- `src/site-studio/editor/EasyEditingTemplateEditor.jsx`
- `src/site-studio/editor/SchemaDrivenTemplateEditor.jsx`
- `src/site-studio/editor/UniversalSimpleTemplateEditor.jsx`
- `src/site-studio/advanced-editor/AdvancedVisualEditor.jsx`
- `src/site-studio/professional-editor/ProfessionalEditorWorkspace.jsx`
- `src/site-studio/packages/registry.js`
- `src/site-studio/drafts/draft-service.js`
- `src/site-studio/drafts/supabase-draft-adapter.js`
- `src/site-studio/workspace-draft-binding.mjs`
- `src/site-studio/workspace-load-scope.mjs`

The legacy product is a Vite/React Site Studio application, not a Next.js app. We must port its product behavior and verified contracts into the new architecture rather than copy its app shell or assume file-level compatibility.

The editor is a multi-mode system, not one simple form:

- Easy Editing: template-specific guided controls, image/crop tools, collections and guided editing.
- Simple Editing: schema-driven inspector, preview selection, section controls, collection editing and undo/redo.
- Advanced Visual Editing: canvas/section and element selection, responsive section/layout overrides, layers/groups, resize and reorder operations, desktop/tablet/mobile viewports and zoom.
- Professional Editing: operation-based editing state, undo/redo, save snapshots, conflict handling, canvas selection/geometry, responsive viewports, grid/guides and inspector controls.
- Shared workspace services: selected-project/draft binding, stale-load cancellation, package/schema identity, revision-aware persistence, image upload/asset resolution, save/publish/exit flows and recovery.

Draft persistence is a key architectural contract: documents are validated JSON for a registered template package; draft service and transport adapter are separate; server RPCs enforce owner scope and atomic consecutive revisions; stale revision conflicts are surfaced rather than blindly retried. Mutable drafts are distinct from immutable published snapshots. A local preview is not publication.

The legacy register identifies two launch templates only: BioStudio and SkillBridge Education. The registry also contains retired packages; retired entries must not silently become selectable templates. The template-first decision in the clean-slate project remains in force.

The old workspace imports Assist-related modules. Those imports and AI capabilities are not a requirement to port. Keep the useful non-AI customer support/Connect capabilities distinct from AI Assist and only consider them within the approved non-AI scope.

## Forge branch findings

Read-only documents inspected on `work/forge-live-studio-20261216`:

- `docs/forge-live-studio-stage-01.md`
- `docs/forge-live-studio-stage-02.md`
- `docs/forge-live-studio-stage-03.md`

The branch describes a private, versioned static-site generation and customer-delivery workflow: immutable project/version/hash records, bounded HTML payloads, private R2 storage, exact readback/hash verification, owner review with time-bound signed receipt, verified recipient identity, sandboxed preview, explicit public-delivery controls, stable public URL and coordinated deletion/cleanup.

Important limitations from its own evidence report:

- Native and disposable SQL/Worker/R2 checks were recorded, but these are not proof of full application build, mounted browser acceptance, signed live two-account acceptance, or hosted activation.
- Release/public flags default closed.
- Customer delivery, public serving, cleanup and deletion are tightly coupled. Do not integrate assignment or delivery until the deletion barrier, durable object manifest, orphan/uncertain-write recovery and rollback contracts are implemented and tested together.
- The intended `.bmw.zip` signed package format is described as a standard to verify; the handoff explicitly says a complete package signing/import protocol was not established.
- No production deployment, live customer assignment or real payment is authorized by this audit.

Forge is therefore a later, isolated integration after the core Site Studio and asset/security boundaries are stable. Do not copy its whole branch or enable its feature flags as part of the initial editor work.

## Domain branch findings

Read-only handoff inspected on `work/domain-consolidated-review-20261214`:

- `docs/domain-engine/integration-handoff-v1.0.md`

The handoff describes isolated proposal work for domain registration, renewal, transfer, attach/detach, DNS proof, registrar adapters, quote/profit calculations, wallet and owner review. It explicitly states the proposal is not integrated, not operationally accepted and not commercially approved. No live registrar API, real purchase, DNS mutation or customer-domain activation was established. The proposal also notes in-memory stores are not durable or shared across processes.

Domain capabilities must be treated as a separate product subsystem with explicit state machines, provider abstraction, idempotent operations, durable persistence, account/site authorization, auditability and recovery. Start with safe domain inventory and site-domain binding architecture; do not imply live registration/renewal automation until real provider, DNS/TLS, payment and recovery contracts are separately approved and verified.

## AI exclusion

`work/assist-consolidated-preview-20261214` is confirmed as a legacy reference branch, but AI support integration is explicitly out of scope. Do not port, enable, configure or add AI-provider dependencies, AI Assist UI, AI workflows or AI-generated customer support. Existing non-AI support/Connect source may be evaluated separately without importing AI.

## Integration sequence

1. Complete a source inventory of the unified Site Studio routes, active template packages, editor modes, draft lifecycle, assets, publishing, dashboard and non-AI support. Identify source-level status separately from tested/operational status.
2. Define clean-slate domain contracts and an editor architecture that preserves the unified user experience while fitting the Next.js/server boundaries.
3. Implement the template registry and read-only template catalogue/preview, with only approved active templates exposed.
4. Implement the editor shell and template-driven editing modes over a validated document model; preserve project binding, autosave/revision conflict handling, recovery and responsive preview.
5. Integrate image assets only after tenant-scoped upload/read/delete contracts and disposable integration tests are in place.
6. Integrate site publishing and public rendering as a separate, entitlement-checked lifecycle.
7. Evaluate Domain proposal components and build durable, provider-neutral domain management incrementally.
8. Evaluate Forge Live Studio only after core site, asset, deletion and delivery lifecycle contracts are stable.
9. Keep AI excluded.

## Safety and evidence rules

- All new implementation commits target `rebuild/clean-slate` only.
- Legacy branches are read-only references; no commits, merges, branch changes or deployments were made to them.
- Production `main`, hosted Supabase, secrets, payment systems, R2 buckets and hosting resources were not modified.
- Do not treat legacy documentation, synthetic fixtures, disposable SQL tests or prior CI runs as current hosted/mounted acceptance.
- Preserve exact source SHAs and test evidence in follow-up reports as each subsystem is audited.
- The clean-slate architecture is not yet feature-equivalent to the legacy unified branch. The editor, template catalogue UI, image management, publishing, domain and Forge features remain to be implemented and verified.

## Evidence references

- Unified editor source branch: `work/unified-activation`.
- Unified register: `docs/release/unified-activation/REGISTER.json`.
- Unified operating agreement: `docs/release/unified-activation/OPERATING-RULES.md`.
- Forge stages 01–03: `docs/forge-live-studio-stage-01.md`, `-02.md`, `-03.md`.
- Domain handoff: `docs/domain-engine/integration-handoff-v1.0.md`.
- Clean-slate template-first architecture: `docs/engineering/template-first-site-creation.md`.
