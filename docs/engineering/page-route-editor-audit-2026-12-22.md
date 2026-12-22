# Page, route and editor audit — 2026-12-22

**Repository:** `bhavishyacodz-main/Bring-My-Web`  
**Branch:** `work/unified-studio-replacement`  
**Scope:** the 35 findings supplied in the page/route review, plus the previously pending My Sites, editor, renderer, media, autosave/undo-redo and theme source review.

This is a source-level implementation record. It is not a runtime test report or launch approval.

## Finding disposition

| ID | Disposition | Implementation / reason |
|---:|---|---|
| 01 | Fixed | Callback redirect validation now parses against an origin, rejects control characters/backslashes, and compares the parsed origin. Added regression coverage. |
| 02 | Fixed | The validated return path is preserved in callback failure redirects. |
| 03 | Fixed | Profile lookup errors render a recoverable message and retry link instead of failing the whole settings page. |
| 04 | Fixed | Account settings link directly to the secure password-reset flow. |
| 05 | Blocked by policy decision | Account deletion is intentionally not exposed until financial-record retention and customer-data deletion rules are approved. No retention periods or deletion promises were invented. |
| 06 | Fixed | Unverified accounts can request a confirmation email directly from settings. |
| 07 | Fixed | Pricing lookup failure is distinct from an empty plan catalogue and has a retry link. |
| 08 | Fixed | Pending draft name/template values survive gallery search. |
| 09 | Fixed | Clearing gallery filters retains pending draft context. |
| 10 | Fixed | A published catalogue entry with a missing local package now renders an explicit unavailable/retry card rather than silently disappearing. |
| 11 | Fixed | Internal package version metadata is no longer shown as customer-facing template copy. |
| 12 | Fixed | Starting prices include the publishing duration. |
| 13 | Fixed | Gallery cards use concrete template use cases instead of generic tags. |
| 14 | Fixed | Empty search results, an empty published catalogue and a failed pricing lookup have distinct messaging. |
| 15 | Fixed | Preview return navigation accepts only the exact gallery pathname and rejects unsafe absolute/protocol-relative inputs. |
| 16 | Fixed | Internal template version metadata is removed from the customer preview. |
| 17 | Fixed | Preview shows the authoritative starting plan and plan-specific included limits through the commercial-plan benefits helper. |
| 18 | Fixed | Preview explains that choosing a template creates a private, editable draft; internal snapshot terminology is removed. |
| 19 | Fixed | Repeated `q` parameters are treated as no single search string instead of calling `.trim()` on an array. |
| 20 | Fixed | Page numbers are validated and capped before calculating offsets. |
| 21 | Fixed | Enquiry timestamps use the explicit `Asia/Kolkata` timezone. |
| 22 | Fixed | Valid email-shaped searches use an exact email filter with wildcard characters escaped; general search remains sanitized before the multi-column filter. |
| 23 | Fixed | Invalid website filters produce an explicit message and an impossible site predicate rather than silently switching to all websites. |
| 24 | Fixed | Enquiry ordering uses a unique ID as a secondary sort key. My Sites sorting also uses a deterministic ID tie-breaker. |
| 25 | Fixed | The corrected pagination query no longer requests a second exact count. |
| 26 | Partially optimized | Out-of-range pages are bounded and the correction query is count-free. A second data query is still used only when the requested page exceeds the actual last page. |
| 27 | Fixed | Enquiry retry links preserve the active search, sort and website filters. |
| 28 | Deferred pending measurement | Existing owner/time and site/time indexes were inspected. A substring-search/trigram index is not added without a representative query benchmark and query-plan evidence. |
| 29 | Fixed | Landing metadata distinguishes BioStudio WhatsApp enquiries from SkillBridge's enquiry inbox. |
| 30 | Fixed | Public publication retrieval is request-memoized with React `cache`; it is not persisted across requests. |
| 31 | Intentionally not cached across requests | Public publication routes remain dynamic so expiry, revocation and current publication state are checked on each request. |
| 32 | Fixed | Public metadata uses the approved hero image, falling back to the approved logo only when that asset is in the immutable publication asset manifest. |
| 33 | Fixed when `APP_URL` is configured | Canonical and social URLs are absolute and derived from the validated application origin. Local environments without `APP_URL` omit absolute canonical/image metadata instead of inventing a host. |
| 34 | Intentionally privacy-preserving | Unavailable/expired/private publications continue through generic not-found handling so the route does not disclose whether a private or expired site exists. |
| 35 | Fixed | Public asset path segments are URL-encoded. |

## Additional source review

### My Sites

- Reviewed `src/features/sites/workspace-sites.tsx`.
- Search, status filters, grid/list switching, refresh, deletion recovery, expiry/renewal links and public-link actions are present.
- Dates now display in India time rather than appending a misleading UTC label.
- Name, status and updated-time sorts have deterministic ID tie-breakers.

### Unified Studio and editing

- The active edit route uses `OriginalEditorWorkspace` and the Easy Editing/Unified Studio experience.
- Server draft writes use revision-based optimistic concurrency; a 409 conflict blocks further save/publish until the newer version is reviewed.
- BioStudio and SkillBridge use the flow autosave gate with a four-second quiet period. Autosave pauses while offline, invalid, busy, in a panel/customization flow, previewing or conflicted. Local recovery is separate from server persistence.
- Undo/redo is bounded to 50 snapshots by default.
- The editor provides focused mobile edit/preview modes and desktop preview/editor layout; tablet preview selection is also retained when navigation recovery restores editor context.
- The editor upload limit was inconsistent with the server's 3 MiB limit. All three upload paths now enforce 3 MiB before upload and again after crop processing.

### Template renderers, crop and themes

- Reviewed the BioStudio, SkillBridge and RentAnything renderer entry points and the template registry.
- BioStudio and SkillBridge are the published launch templates. RentAnything remains unpublished; the public publication resolver rejects templates whose registry status is not published.
- BioStudio and SkillBridge photo crop flows are present. Crop output is checked against the same 3 MiB server limit before upload.
- The global theme tokens and workspace dark-mode selectors were source-inspected. Published customer websites intentionally keep their own template palette instead of inheriting the workspace theme.

## Tests added or updated

- `tests/auth-callback-redirect.test.ts`: parsed-origin, external/protocol-relative, backslash and control-character cases.
- `tests/auth-flows.test.ts`: sign-in and callback control-character return-path regressions.
- `tests/unified-studio-editor.test.tsx`: editor upload/server 3 MiB limit parity, including cropped output.
- `tests/public-site-metadata.test.ts`: absolute canonical URL and approved social image metadata.
- `tests/flow-reliability.test.ts` and `tests/simple-editor-history.test.ts`: tablet preview restoration, bounded undo/redo and in-flight-save history behavior.

**Execution status:** these tests have been added but were not executed in this source-edit session. `npm run check:all`, browser preview tests, mobile/desktop visual acceptance, and the full local auth/media integration tests remain unverified. Do not treat source review as a passing test run.

## Release gates still open

1. Run `npm run check:all` in the supported Node 24.24.0 environment.
2. Run the local browser preview suite and inspect the editor, My Sites, settings, gallery and public pages at mobile and desktop widths.
3. Benchmark enquiry search with representative data before deciding whether to add trigram or composite indexes.
4. Approve the account retention/deletion policy before adding an account-deletion request workflow.
5. Keep public caching disabled across requests until expiry/revocation semantics are proven safe.

No hosted Supabase schema/data mutation, deployment or GitHub Actions run was performed as part of this audit.


## Follow-up hardening on the same branch

The branch received additional implementation commits after the original audit record. The branch subsequently received publication retry hardening and duplicate-publish guard commits; see the latest branch history for the authoritative HEAD.

Source-reviewed additions include:

- Draft API writes now require same-origin requests, authenticated users, JSON content, a bounded request body, validated revision/document envelope, private no-store responses and explicit conflict/size/timeout error codes.
- `readBoundedRequestText` enforces a byte ceiling while streaming, rejects malformed UTF-8, cancels oversized/aborted/timed-out streams and has focused regression tests.
- Supabase auth failures are classified into expired-session versus temporary-auth-unavailable responses instead of collapsing every failure into a generic response.
- My Sites category, search, count and sort behavior is extracted into tested utility functions, including stable tie-breaking and handling unknown statuses.
- Create-site recovery and public-enquiry payload validation have focused tests.
- Publication writes attempt a narrowly scoped read-after-uncertain-write reconciliation before asking the customer to check publication history; publication history supports bounded version-cursor pagination.

These are source-review observations, not executed test results. The draft-body reader and route were inspected directly; the new test files were inspected, but no test command was executed in this environment.

## Current verification boundary

The latest commit was fetched from GitHub and its patch reviewed. This environment still does not provide a checked-out repository/runtime suitable for running the project's Node 24.24.0 validation suite. Therefore the following remain unverified and must not be described as passing:

- `npm run check:all`
- browser tests and visual acceptance on mobile/tablet/desktop
- local auth/media integration tests
- representative enquiry-search query plans and benchmarks

The account-deletion workflow remains intentionally blocked pending an approved retention/deletion policy. Public routes remain uncached across requests by design. No hosted Supabase mutation, deployment or GitHub Actions run was performed.


## Publication retry follow-up

- Publication recovery now checks the site's current published version and verifies owner, template and source draft revision before treating an uncertain RPC result as committed.
- The editor checks the latest publication history before retrying a publish after an ambiguous/lost response. It only treats the draft as already published when the latest publication version equals the current version and its source draft revision exactly matches the saved draft.
- The duplicate-publish predicate is shared by the editor and publication controls and has focused tests for matching version/revision, stale version, changed draft, missing history and unpublished state.

This follow-up is source-reviewed. The focused publication-control test was added but has not been executed here; the full validation and browser acceptance gates above remain open.
