# Easy Editor architecture and legacy renderer compatibility

**Status:** single-editor product contract  
**Updated:** 2026-12-20

## Product contract

BringMyWeb exposes one customer-facing editing experience: **Easy Editor**. Simple, Advanced Visual, and Professional are not selectable modes, hidden workspaces, or capability flags. Both registered launch templates use the same Easy Editor workspace and the same canonical `SiteDocument`.

The manifest declares `editorMode: "easy"`. It does not advertise a list of modes or per-mode readiness. The registry is the source of truth for the supported template package and its editor contract.

## Easy Editor workspace

The shared workspace is `src/features/templates/editor-workspace.tsx`. Template-specific navigation comes from `easy-editing-config.ts`; the editor does not maintain separate document formats or mode-specific persistence.

The Easy interface retains:

- Template-specific guided editing areas and section selection.
- Schema-derived primitive fields and collection editing, including bounded add, remove, and reorder operations.
- Package-owned Design and Colours & type controls through `easy-design-controls.tsx`.
- Template-owned ready-made section designs through `ready-made-section-picker.tsx`.
- Section visibility, ordering, optional section addition, and removal, while required sections remain protected.
- Desktop, tablet, and mobile preview sizing.
- Shared validation, bounded undo/redo history, and the existing versioned draft save lifecycle.
- Revision-aware local browser recovery for authenticated drafts. Recovery is offered only after site, template, schema validation, and base-revision checks; stale recovery is not restored automatically.

Preview-only routes remain local and do not gain a database write path. Persisted site editing continues to require the authenticated site context. Save is explicit; this editor does not autosave to the server or publish websites.

## Canonical document and change boundary

All Easy edits create immutable document updates and pass through `validateTemplateDocument` before they are committed to the workspace history. Invalid updates are rejected without replacing the current document. Undo and redo operate on the same canonical document snapshots.

Collection edits are schema-bounded. Required template sections cannot be removed, and required enquiry fields/contact routes retain their package-specific constraints. Draft persistence remains separate from local editing: the authenticated draft endpoint enforces ownership and expected revision, and a stale revision blocks further saves until the latest draft is reloaded.

## Legacy `metadata.advancedEditor` rendering compatibility

Removing the Advanced editor interface must not silently change the appearance of documents created by earlier editor versions. The renderer therefore continues to interpret the existing `metadata.advancedEditor` shape as a **read-only compatibility input**.

The compatibility behavior lives in `template-renderers.tsx`:

- `metadata.advancedEditor.elements[sectionId].visible === false` keeps that section out of the rendered preview, in addition to the document's canonical `section.enabled` flag.
- Existing per-viewport section styles under `elements[sectionId].responsive` continue to produce bounded CSS for desktop, tablet, and mobile.
- Existing desktop element geometry under `elements[sectionId].elementLayouts` and tablet/mobile geometry under `responsiveElementLayouts[viewport]` continue to apply to trusted renderer-authored `data-av-path` bindings.
- CSS values, section IDs, editable paths, numeric dimensions, rotations, and grid column counts remain constrained before styles are emitted.

Easy Editor does not expose the legacy layer tree, element selection, geometry controls, snapping, pointer resizing, keyboard geometry shortcuts, or lock controls. Legacy layout/visibility metadata is not rewritten merely because the customer edits another field. Legacy lock flags are not an Easy Editor permission boundary; authorization and document validity remain enforced by the authenticated draft service and trusted template schema.

Do not remove the renderer compatibility code or its regression tests as part of UI cleanup. A future metadata migration must be a separate, versioned document migration with explicit fixtures and backwards-compatibility tests; it must not be coupled to removing the old editor UI.

## Removed implementation surface

The retired mode-specific workspace branches and components are removed rather than left dormant. The deleted implementation included the Advanced layer/geometry inspector, Advanced canvas model, alignment-guide interaction model, and Professional operation model. Their old UI-only CSS and browser tests are removed with them.

The renderer's legacy metadata interpretation is deliberately retained independently of those UI modules. This separation prevents editor implementation details from becoming a requirement for rendering existing saved documents.

## Regression coverage

- `tests/editor-workspace.test.tsx` checks that both launch templates render the Easy-only workspace contract, retain guided navigation and core editor actions, and do not expose retired mode UI.
- `tests/template-renderers.test.tsx` checks the original template renderers and explicitly constructs legacy `metadata.advancedEditor` fixtures to verify hidden-section and responsive/element-layout compatibility.
- `tests/templates.test.ts` checks that every registered template declares only `editorMode: "easy"` and has no plural `editorModes` or `modeReadiness` manifest fields.

These tests complement the existing template schema, authenticated draft, revision-conflict, and recovery tests. A passing local suite is required before considering the branch verified. PGlite coverage is not a substitute for testing migrations and RLS against a real disposable PostgreSQL/Supabase environment.
