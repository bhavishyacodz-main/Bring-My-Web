# Visual Editor Parity Architecture — 2026-12-19

## Decision

The previous `black-jee/bringmyweb-backup` branch `work/unified-activation` is the functional reference for the customer-facing Site Studio and its editor. The clean-slate product must preserve the multi-mode editing experience, not replace it with a simplified template form or a Production-derived editor.

Implementation target: `bhavishyacodz-main/Bring-My-Web` on `rebuild/clean-slate` only.

The previous app is Vite/React. The clean-slate app is Next.js App Router. Port behavior, data contracts and tested invariants into the new architecture; do not transplant the old application shell, routing assumptions, Supabase browser initialization or deployment configuration.

## Reference editor modes

The unified branch has four distinct editing experiences:

1. **Easy Editing** — template-specific guided controls, collections, image/crop tools, guided steps, sample content and recovery where supported.
2. **Simple Editing** — universal schema-driven editor with inspector controls, preview selection, section controls, collection editing, validation and undo/redo.
3. **Advanced Visual Editing** — visual canvas, section/element selection, visibility/lock state, ordering/layers/groups, layout and responsive overrides, resizing, desktop/tablet/mobile viewports and zoom.
4. **Professional Editing** — operation-based editing contract, inspector controls, canvas selection/geometry, responsive viewport, grid/guides, bounded undo/redo history, save snapshots and explicit conflict handling.

The mode-selection experience and per-template capability checks are part of the product. A mode must not be shown as available for a package until its editor manifest and renderer support the required contract. If a package cannot support a mode, explain that safely and preserve the draft.

## Canonical document and template contract

- Every website draft is structured JSON for a trusted, versioned template package.
- A package has stable package ID, package version, schema version, validated default document, renderer and explicit editor capability/field manifest.
- The renderer is trusted application code. The document is data; do not execute arbitrary customer HTML, JavaScript, import paths or component names.
- All modes edit the same canonical document. Editor-specific UI state (open panels, selected element, zoom, current viewport, guides) must remain separate unless it represents actual responsive website content.
- Advanced responsive layout overrides must be explicit, schema-validated and versioned. Do not serialize transient canvas selection or arbitrary DOM measurements into the website document.
- Required template sections and package-specific invariants must be enforced by the document validator, not only hidden or disabled in the UI.

## Draft lifecycle and reliability

Port these contracts from the unified source:

- Draft service is independent of the persistence transport adapter.
- Load is scoped to the exact authenticated owner and selected site/draft; the result is zero or one matching record.
- Save includes the selected site/draft identity, expected current revision, package ID/version, schema version and validated document.
- Server persistence atomically compares the expected revision and accepts only the next consecutive revision. Stale writes surface a conflict; never blindly retry or silently overwrite another tab's work.
- A saved receipt may advance revision but cannot change owner, site, draft or package identity.
- Navigation/account/site changes invalidate old asynchronous loads and delayed save callbacks. A stale response must not overwrite the newly selected site.
- Autosave is scoped to the active owner/site/draft, pauses while offline, invalid, conflicted or in a modal/preview flow, and reports honest save/recovery state.
- Local recovery is a separate, explicitly scoped recovery copy. Never merge an old recovery snapshot over a newer server revision automatically.
- Undo/redo must operate on validated document changes and have a bounded history. Save/restore/discard behavior must be explicit.
- Draft edits do not require a publishing entitlement. Publishing is a separate, server-authorized lifecycle and creates an immutable published snapshot.

## Image and asset contract

- Image upload is an explicit asset workflow, not an arbitrary URL field.
- Upload, read, transform/crop metadata, replacement and deletion are owner/site scoped and validated by the server.
- Asset references in documents use stable IDs, not long-lived signed URLs. Resolve temporary read URLs at the presentation boundary.
- Handle stale image loads, project switching, upload cancellation/uncertain outcomes, orphan cleanup and quotas without leaking another site's assets.
- Do not begin editor image integration until the new asset authorization and lifecycle contract is reviewed and locally tested.

## Next.js implementation boundaries

- Server Components load authenticated workspace/site metadata through server-only services.
- A client-side editor workspace owns canvas interaction, selection, panel state, undo/redo and optimistic local document state.
- Server Actions or narrow Route Handlers are the only write boundary for draft creation and persistence. They call `requireUser()`, derive owner identity from the verified session, validate the package and document on the server, and use the session-bound Supabase client plus RLS.
- Never trust a client-supplied owner ID, package definition, version, schema or entitlement result.
- No service-role key in browser bundles or routine customer writes.
- Keep editor mode components behind typed interfaces so Easy, Simple, Advanced and Professional modes share document, asset, save, publish and exit contracts without duplicating persistence logic.

## Launch package scope

The unified register identifies BioStudio and SkillBridge Education as the two launch template packages. The legacy registry contains retired packages too; retired packages are not selectable merely because their source files remain present.

The new catalogue remains template-first, as already decided. It must show only reviewed/published packages with supported editing capabilities. A template preview is read-only and does not create a site.

## Delivery phases

1. **Template foundations:** define package types, trusted registry, schema validation, capability manifest and tests for the two launch packages. Build read-only catalogue and template preview. No customer draft writes yet.
2. **Draft contract:** add package-version persistence and migration on the local Supabase development stack; test RLS, revision conflicts, exact-site binding, stale-load cancellation and owner isolation.
3. **Simple/Easy editor:** implement the shared editor shell, guided and schema-driven controls, document history, scoped recovery and real local Auth/site integration.
4. **Advanced visual editor:** port canvas selection, section/layer operations, responsive overrides, visibility/locking, resize and groups through the same canonical document validator.
5. **Professional editor:** port the operation contract, inspector, grid/guides, geometry, bounded history and save snapshots.
6. **Asset integration:** add secure image upload/read/crop/replacement after asset contract acceptance.
7. **Publishing and public renderer:** separately integrate server-authorized publishing, immutable versions, public read restrictions and site-specific entitlement.
8. **Domain and Forge:** domain engine after durable provider-neutral contracts; Forge Live Studio after site, asset, deletion, review and delivery boundaries are stable.


## First implementation slice — development editor workspace

The development-only template preview route now mounts a local editor shell against an in-memory clone of the trusted template default document. It uses the actual migrated BioStudio or SkillBridge renderer, not a separate mock preview.

Implemented in this slice:
- shared editor chrome and readiness-gated mode selector;
- schema-backed primitive inspector fields for the selected section;
- canvas marker and section-list selection;
- optional section add/remove, section visibility, and section reorder;
- bounded local undo/redo history;
- desktop/tablet/mobile preview widths;
- full document validation before applying each change.

This is intentionally not a feature-parity claim. Easy and Simple currently share the initial schema-backed inspector; template-specific guided flows still need migration. Advanced Visual is available in the shared workspace. Professional is now an explicitly limited local preview while its authenticated save/conflict lifecycle remains unimplemented. Collection editing, image tools, autosave, recovery, persistence, site binding, revision conflicts and publishing are not connected. Changes are discarded when the development preview session ends. No database writes occur.

The initial editor slice was committed after workflow `50411419845` started. That run's verify job passed, but its local-auth job remained in progress at disposable Supabase startup when last checked. No workflow run was returned for the subsequent editor commits; a fresh full CI run and mounted browser tests are still required before this slice is considered verified.


## Simple collection controls and Advanced Visual model foundation

The initial workspace now has schema-driven collection editing for object arrays with stable `id` fields. It supports item creation from trusted schema defaults, primitive field editing, remove/reorder operations, and declared min/max item limits. Every operation is validated against the package document schema. Image collection fields and richer per-template Easy flows are still not migrated.

The first Advanced Visual model foundation is in `src/features/templates/advanced-editor-model.ts`. It provides immutable initialization of the legacy-style `metadata.advancedEditor` state, section visibility/locking, per-viewport section style overrides, and bounded per-element geometry storage. Tests cover validation and separation of viewport state. This is not a mounted Advanced Visual editor: canvas hit-testing/selection, drag/resize interaction, element layer operations, named groups, keyboard controls, renderer application of geometry and persistence/conflict handling remain future work. Advanced mode must remain disabled until those behaviors are implemented and accepted.

The Easy mode still needs its package-specific guided workflows, smart-start flow, BioStudio crop/photo panel, SkillBridge enquiry form controls, recovery and upload interactions migrated. The shared Easy/Simple field inspector is only a starting point and must not be described as parity.

## Explicit exclusions and guardrails

- AI Assist and AI-provider integration are excluded. Do not port Assist UI, providers, prompts, AI workflows or dependencies.
- Non-AI Connect/support is a separate optional scope and must not pull in Assist dependencies.
- Domain branch proposals are not active registrar operations. No purchases, DNS mutations or automation activation until provider and operational contracts are separately accepted.
- Forge branch evidence is not full mounted/live acceptance. No customer assignment or public delivery until deletion, recovery, signing and delivery gates pass.
- No Production `main`, hosted Supabase, live payments/refunds, secrets, deployments or legacy source branches may be modified as part of these phases.

## Acceptance standard

The editor is not considered feature-parity complete until a real local authenticated user can choose a supported template, open each supported mode, edit and preview the same document, use responsive views, save/reopen without loss, recover safely, handle revision conflicts, upload and replace only their own assets, and publish only through the separately authorized publishing lifecycle. Include negative cross-user/site tests, keyboard/accessibility checks and mobile/desktop mounted tests.

Source reference: `docs/engineering/legacy-branch-integration-audit.md` in the clean-slate repository, plus the exact legacy files listed in that audit.


## Template-specific Easy Editing slice

The shared editor now has a template-aware Easy navigation layer, not a separate editor implementation. BioStudio groups profile/home, services, products, reviews and contact/footer content. SkillBridge groups academy identity, courses/fees, faculty, admission enquiries and contact details. Groups resolve against the current document so missing optional sections are not offered. The selected group routes into the same section inspector and canonical document used by Simple Editing.

The SkillBridge admission form keeps name and message required and requires at least one of email or phone to remain visible. Schema enum fields use select controls and long text fields use bounded textareas. The original BioStudio design/colour preset engine, photo crop/upload tools and full guided customization screens remain separate migration tasks; the current Easy layer is navigation and schema-backed editing, not complete legacy parity.


### Original design and palette preset controls

Easy mode exposes Design and Colours panels for both migrated packages. BioStudio applies the original complete style presets, palette choices, typography choices and supported section layout variants through the migrated package functions. SkillBridge applies its original complete academy styles and palettes. These updates mutate the same validated document and are covered by preset regression tests. This is not a separate theme editor or a parallel editor state.


## Advanced Visual editor — first functional slice

Advanced Visual is a mode within the existing shared editor workspace, not a separate editor. It uses the same validated `SiteDocument`, selection state, undo/redo history and migrated BioStudio / SkillBridge renderers. Both template manifests now mark Advanced mode schema-backed.

The Advanced inspector provides section visibility and lock state, selected template-field inspection, per-viewport section width/minimum height/padding/gap/grid-column/alignment/justification settings, and per-viewport element geometry (x/y/rotation/width/height) for fields exposing the template's `data-av-path` binding. The preview renderer applies safe responsive CSS to the corresponding section and element. Locked sections cannot have content or structure changed through Easy, Simple or Advanced mode; layout metadata remains adjustable.

This slice does not yet provide direct pointer drag/resize handles, snapping/guides, image upload/crop, durable autosave/recovery, revision conflict handling or publishing. Element geometry currently uses numeric inspector controls. Do not describe this as full legacy editor parity until those capabilities are migrated and verified.


### Direct canvas movement

Advanced mode now supports pointer dragging for template-bound fields that expose `data-av-path`. The editor resolves the selected field and section, computes movement relative to the preview scale, and commits x/y geometry through the validated shared document and undo history. Locked sections reject movement. Rotation and dimensions remain inspector-controlled; direct resize handles, snapping and alignment guides remain future work.


### Canvas resizing and alignment

Advanced mode now offers a lower-right resize affordance for selected template-bound fields. Pointer resizing writes width/height into the same viewport-specific element layout metadata; movement writes x/y. The renderer applies bounded dimensions to text fields and uses `inline-block` where necessary. Movement snaps to an 8px grid by default and can align same-section sibling fields by matching left/right/center and top/bottom/center edges within an 8px tolerance. Alignment guides render at matched coordinates. These are local preview edits committed through the shared document validator and undo stack; no durable draft save exists yet. Cross-section snapping, live guides while dragging, full multi-edge resize handles and browser-level interaction coverage remain future work.


### Eight-direction handles and live alignment guides

The Advanced canvas displays eight resize affordances on the selected/hovered editable field. Pointer proximity determines north/east/south/west edges and their corner combinations. Edge resizing updates one dimension; corner resizing updates both. West/north resize keeps the opposite edge anchored by updating x/y as well as width/height. A shared model helper calculates handle regions and is unit-tested for all eight directions and the center drag region. Directional cursors communicate the active handle.

While an element is moved, the workspace calculates live alignment guides against sibling editable fields in the same section, matching left/right/center and top/bottom/center edges. Release snaps to a nearby alignment when within tolerance, otherwise to the 8px grid. Resize remains grid-snapped; live sibling alignment during resize and cross-section alignment are future enhancements. These edits still modify only the in-memory document and shared undo history.


### Keyboard-accessible Advanced Visual canvas editing

- Selecting an editable canvas field moves keyboard focus to the canvas region. In Advanced mode, arrow keys move the selected field by one canvas unit; Shift+Arrow moves it by eight units. Alt+Arrow resizes the selected field by one unit, and Alt+Shift+Arrow resizes by eight.
- Keyboard geometry changes use the same bounded updateElementLayout model, current responsive viewport, shared validation and undo/redo history as pointer interactions. Locked sections remain non-editable. Unsupported keys do not intercept normal browser behavior.
- getKeyboardLayoutPatch is a pure, bounded model helper with tests for movement, resize, unsupported keys, limits and invalid step sizes.
- This improves keyboard access for fields already exposed through the template renderer data-av-path contract. It does not yet constitute a complete keyboard-only editor: focusable canvas selection, layer navigation, keyboard section reordering and screen-reader announcements for live geometry remain future work.


## Professional Editing — first operation-contract port

The legacy Professional operation boundary is now implemented as a pure module in `src/features/templates/professional-editor-model.ts` and is mounted as a mode in the existing `editor-workspace.tsx`. It does not create a second editor or a second document format.

Implemented operations:
- `set-section-property`: accepts only a direct `props.<registeredProperty>` path declared by the selected section's trusted package schema; applies immutable updates and validates the complete resulting document.
- `set-section-enabled`: accepts only a boolean and rejects disabling package-required sections.
- `move-section`: accepts only `up` or `down`, rejects unknown sections and treats document boundaries as no-ops.

All operations reject unknown operation keys and unsupported operation types. The shared workspace routes Professional primitive-field edits, section visibility and section ordering through this operation contract and then through the same document validation, lock checks and shared undo/redo history. Professional preview intentionally omits collection editing and section add/remove because those operations are not in this first ported contract. Other modes retain their existing behavior.

The Professional mode is selectable but visibly labelled **Local preview · no save** while manifest readiness remains `limited`. This is intentional: no save, autosave, draft recovery, revision conflict, or publish controls are claimed or enabled. The legacy save snapshot and optimistic-revision semantics are documented as the next persistence milestone, to be implemented only against the clean-slate authenticated draft service.

Tests added in `tests/professional-editor-model.test.ts` cover registered-property mutation and immutability, unregistered property rejection, extra operation fields, required-section protection, optional visibility, reorder/boundary behavior, missing sections and unknown operations. CI execution for this new module is pending the workflow triggered by the current development tip.


## Authenticated versioned draft persistence

The unified workspace now accepts an optional persisted-site context. Development template previews remain in-memory only; owner-scoped site editing loads the exact stored document and revision from `/dashboard/sites/[siteId]/edit`.

- Migration `20261219070000_versioned_site_drafts.sql` adds `template_version`, `content_schema_version`, and monotonic `revision` columns. Existing rows are marked `legacy-unversioned` and cannot silently be opened against a different current package version.
- `getSiteDraftForUser` scopes reads to both the authenticated user ID and site ID, requires exact registered template and schema versions, and validates the stored document before rendering.
- `saveSiteDraft` re-reads the owner-scoped row, validates the 1 MB JSON snapshot against the trusted package schema, and uses a single conditional UPDATE constrained by site ID, owner ID and expected revision. The database row update is the compare-and-swap boundary; exactly one concurrent writer can advance a given revision.
- `PUT /api/sites/[siteId]/draft` independently verifies the cookie-backed identity with `auth.getUser()`. It does not accept a user ID or template ID from the client. It returns 409 on stale revisions, 404 for unavailable owner-scoped drafts, 422 for schema/version errors, and 401 for unauthenticated requests.
- The shared editor displays Save draft only when loaded with a persisted site ID, tracks the last saved snapshot/revision, preserves local edits on network errors, and blocks a stale editor after 409 until the user reloads the latest revision. It does not autosave or publish.
- The dashboard links owned sites to the authenticated editor. The development-only template preview route still has no database write path.

Local integration coverage now creates a synthetic owner-owned BioStudio draft, opens the authenticated editor, saves a valid versioned snapshot, verifies revision 1 and persisted schema/template versions, then submits a stale revision 0 snapshot and proves it receives 409 without overwriting the saved content. The synthetic user is still signed out and removed through the disposable local Auth lifecycle; no hosted data is involved.


## Revision-aware local draft recovery

The unified editor keeps a best-effort browser recovery snapshot for an authenticated persisted draft while the document differs from its last saved server snapshot.

- Recovery records are versioned and namespaced by site ID in browser local storage. Each record includes the trusted template ID, exact server revision it was based on, timestamp and validated full document snapshot.
- On editor load, recovery is offered only when its site/template identity is exact, its document passes the registered template validator, and its base revision equals the latest server revision loaded by the authenticated page.
- A matching recovery is never applied automatically. The user must choose **Restore local changes** or **Discard recovery**.
- A snapshot based on an older server revision is marked stale and is never restored automatically or offered as a normal restore. The UI explains the mismatch and only offers discarding it; the latest server draft remains intact.
- Restoring a matching snapshot places it into the shared editor document and undo history. It remains unsaved until the user explicitly chooses Save draft.
- Successful server save clears the browser recovery record. A transport failure keeps the local snapshot. After a 409, reloading loads the newest server revision and classifies the old local snapshot as stale, preventing accidental overwrite.
- This is browser-local crash/tab recovery, not cloud backup, cross-device sync, autosave to the server, or publishing. Browser storage can be unavailable or cleared; explicit Save draft remains the durable path.

The recovery parser/model is isolated in `draft-recovery.ts` and covered by unit tests for site scoping, exact revision matching, stale revision classification, malformed records, and cross-site/template rejection.


### Recovery storage lifecycle and reload coverage

The browser snapshot lifecycle now uses a small storage adapter (readDraftRecovery, writeDraftRecovery, clearDraftRecovery) shared by the workspace and unit tests. Reads re-assess site/template/revision identity and run the full trusted template-document validator before exposing a snapshot. Invalid or schema-invalid records are removed. A valid record survives a simulated editor/browser reload through persisted storage; an older base revision is classified stale and remains ineligible for restore. Successful server saves clear the record. These tests exercise storage persistence and revision assessment without claiming a real-browser automation run.


## Current implementation status — 2026-12-19

The earlier milestone notes above are historical snapshots and some describe capabilities before subsequent implementation. Current verified code includes the shared authenticated editor, four editing modes (with Professional still explicitly limited), Advanced pointer movement and eight-direction resize, same-section live movement guides, keyboard geometry edits, responsive layout overrides, versioned authenticated draft saves, optimistic revision conflicts, and revision-aware local recovery. The local-auth workflow also exercises the Professional editor and durable draft-save path.

### Keyboard-accessible canvas element navigation

Advanced mode now exposes explicit **Previous element** and **Next element** controls in the live-preview toolbar. These controls enumerate the selected section's renderer-bound `data-av-path` fields in document order, move the selected outline/inspector binding without pointer use, and return focus to the canvas so existing arrow-key movement and Alt+Arrow resizing can continue. Navigation does not wrap at section boundaries. The pure `getAdjacentElementPath` helper filters invalid field paths, removes duplicates, supports initial selection from either direction, and is covered for forward/backward order, boundaries and empty lists.

This is a targeted keyboard navigation improvement, not a claim that every template control or every editor workflow is fully keyboard/screen-reader complete. Focus order, announcements, image controls and browser-mounted accessibility testing remain acceptance work. CI for the navigation slice is pending.


## Renderer-backed element layers and keyboard selection — 2026-12-19

The legacy `work/unified-activation` Professional Editing contract's renderer-selection milestone was reviewed as the behavior reference. It specifies an element inventory sourced from visible renderer-authored `data-av-path` nodes, scoped to registered document sections, deduplicated by section and path, excluding hidden/aria-hidden nodes, and supporting canvas-to-layer and layer-to-canvas selection.

The clean-slate shared workspace now brings that behavior into Advanced mode without creating a separate Professional workspace:

- The inspector builds an element inventory from the active rendered canvas after each document/section/mode update. Entries must belong to the currently selected registered section and have a visible layout box; hidden and aria-hidden nodes are excluded. Paths are deduplicated.
- Each inventory row is a keyboard-operable button with a visible text label, renderer path, focus-visible styling and `aria-pressed` selected state. Selecting a row updates the same selected-path state, scrolls the renderer node into view and returns focus to the canvas.
- The live-preview toolbar also exposes Previous element / Next element. Navigation uses the same visible inventory and does not wrap at section boundaries.
- The selected element path is announced through a polite live region. Selecting a section container clears a previously selected element path.
- Both migrated launch renderers provide trusted `data-av-path` bindings; the inventory does not infer editable fields from arbitrary HTML or user-authored markup.

Regression coverage renders the inventory and checks its accessible name, selected state and element labels. Pure navigation tests cover order, duplicate/invalid paths, initial selection, boundaries and empty lists. Browser-mounted focus/scroll behavior and screen-reader QA remain outstanding; the current test is server-rendered component coverage, not an end-to-end browser test.


## Hierarchical Advanced layers — 2026-12-19

The shared Advanced inspector now presents a two-level page-structure hierarchy: all registered sections are parent rows, and each expanded section contains its visible renderer-backed editable elements. The selected section expands automatically when selection moves; each disclosure button independently expands/collapses its child list. Selecting a parent section clears element selection and scrolls the section into view. Selecting a child selects its section and element together, scrolls the element into view, and returns focus to the canvas.

Layer rows expose selected/current state, visible/hidden state and locked/unlocked state. Required sections cannot be hidden from this panel. Visibility updates both the document's existing `section.enabled` flag and Advanced section metadata, preventing a previously hidden section from remaining hidden after the layer panel says it is visible. Locking disables element selection from the layer list and disables layout controls; the existing canvas drag guard and shared edit commit guard remain in force. Unlock remains available directly from the layer row.

The hierarchy uses native buttons and labelled checkboxes rather than custom clickable containers, with disclosure `aria-expanded` / `aria-controls`, selected-state semantics, focus-visible outlines and 44px/48px touch targets. Native button and checkbox keyboard activation is preserved (Tab, Enter/Space, and checkbox Space). Regression tests cover the hierarchy's expanded/collapsed states, section selection semantics, required-section visibility protection, locked element/layout controls and synchronized visibility state. These are server-rendered component and pure-model tests; real browser keyboard/touch automation and assistive-technology QA are still required before claiming full interaction parity.


## Cross-section alignment and live resize guides — 2026-12-19

Advanced Visual alignment now compares renderer-bound editable elements across the full canvas rather than restricting guide candidates to the selected section. The same geometry helper calculates live alignment guides for movement and active resize axes. On pointer release, nearby edge/center matches adjust final geometry before the existing 8px grid fallback; inactive resize axes do not produce guides. The helper is isolated and covered for movement, right/bottom resize alignment, left/top opposite-edge anchoring, tolerance and invalid scale. These remain local preview edits through the shared validator and undo history; no hosted data or publishing path is introduced.


### BioStudio button-style controls — 2026-12-19

- Restored the original BioStudio button-style choices (soft, rounded, outline, pill and square) to the template-owned Easy → Colours & type panel.
- The choices use the existing BioStudio preset module and update only the canonical document's BioStudio design metadata through the shared validated commit/undo path. They do not add a shared/global button vocabulary or affect SkillBridge.
- Unit coverage checks every package-owned button style preserves product content and passes the BioStudio document validator. The mounted Chromium editor suite checks selecting Pill and Undo/Redo restoration.
- This is one targeted parity slice; image upload/crop remains blocked on the separately reviewed secure asset lifecycle, and motion controls remain unavailable until package-owned motion and reduced-motion contracts are implemented.
