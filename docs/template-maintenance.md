# Template maintenance

ClassLink and six instant designs are open for creation. Its internal ID is `tpl_skillbridge_education_v1`. Keep the `classlink-` slug prefix so older SkillBridge sites keep their own editor. Both designs use the existing education billing and trial identity.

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

## Instant pages

The six instant designs use `src/features/templates/instant/designs.json`. The slug determines the stable template ID. Never rename an ID used by a customer. Labels follow the field order in `model.ts`. Sample text appears only in catalogue previews. `inbox` enables an owner-only, site-filtered response list and CSV export. Empty inbox designs use My Sites for link sharing, expiry and deletion.

Use Owner Pricing for price edits. The database catalogue is authoritative. The JSON plans describe launch prices for regression tests. To add a duration or change eligibility, also add a migration updating the plan, immutable version snapshot, trial activation and eligibility checks. Use the instant sites migration as a reference. Never edit a deployed migration. Personal links can be forwarded by recipients. Keep them out of the sitemap and search indexing.

Run `node tests/instant.postgres.mjs` against the disposable embedded database. Check the preview, edit, plan selection and publication path before release.

## Add a simple template yourself (phone / Termux)

A template is **not** just an HTML file. It consists of a design, editable fields, a versioned starter document, a publishing plan and (only if needed) a private inbox. The instant family already shares the creation, editor, upload, preview, billing, publication, expiry, My Sites cover and affiliate infrastructure. Start with this family unless you need a completely different database-backed feature.

### 1. Start from the deployed code, not an older local copy

In Termux, open your existing repository. Confirm the production deployment branch in Render first. The example below uses the current branch.

```sh
cd ~/Bring-My-Web
git status
git switch editing-plus-web-betterment
git pull --ff-only
git switch -c template/project-showcase
npm ci
```

Do not overwrite local changes. Use the testing Supabase project and Razorpay Test keys for development. Never put live keys in source code or commit .env.local.

### 2. Decide the purpose and the publishing rules

For example, Project Showcase (illustrative, not enabled by this guide): a project name, role, description, technologies and results; one 30-day ₹99 paid plan; no trial; one site per account; no responses. For a birthday design, use a short duration and no free public trial. A free **draft** is independent of free **publishing**.

Open `src/features/templates/instant/designs.json`. Append a new object inside the array, with a comma after the previous object. Do not alter existing IDs.

```json
{
  "slug": "project-showcase",
  "name": "Project Showcase",
  "intent": "Share a project",
  "description": "Show your project, the tools you used and what you learned.",
  "trial": false,
  "multiple": false,
  "inbox": "",
  "plans": [[30, 99]],
  "labels": ["Project name", "Your role", "About the project", "Tools and technologies", "Results"],
  "sample": ["Solar Study", "Student developer", "A small solar monitoring project.", "JavaScript and sensors", "Recorded daily energy use."]
}
```

Each plan is [days, rupees], not paise. Use an already supported duration (3, 7, 15, 30, 90, 180, 365). The slug becomes `tpl_project_showcase_v1`; it is stable. Exactly five labels and five samples correspond to heading, subtitle, body, details, extra. The shared model adds contact and heroImageAssetId; contact is currently exposed only for résumé and catalogue. Do not change field order or add custom field types without updating the editor, validation and database schema together. Sample text must not become saved customer data.

The registry and launch list discover instant designs automatically. No additional manually inserted gallery card or My Sites cover is required. **Do not deploy this JSON before adding the database migration.**

### 3. Turn your HTML into the template

- Open `src/features/templates/instant/page.tsx`. Use an existing design as an example. Convert static HTML to JSX (className instead of class, close tags, remove inline scripts). Add the new design's branch using `d.slug === "project-showcase"`. Render customer properties from `doc.sections[0].props`, for example `p.heading` and `p.details`. React escapes text; never use untrusted raw HTML, remote scripts or arbitrary iframe embeds. Only use images you have permission to use.
- Add a scoped style to `src/features/templates/instant/instant.css` for `.ix-project-showcase`. The root palette uses --ink, --accent, --paper and --wash. Do not add unscoped body, button, h1 or input rules. For example:

```css
.ix-project-showcase {
  --ink: #173d43;
  --accent: #15685e;
  --paper: #ffffff;
  --wash: #e0f0ea;
}
```

- Add any layout-specific CSS scoped to that class. Use the same stored properties in preview, editing and public rendering. The editor is `src/features/templates/instant/studio.tsx` (check the file in the instant directory). For a new custom interaction, implement its preview-only and active modes separately.
- `src/features/sites/workspace-sites.tsx` loads each authenticated draft preview automatically. The readable fallback can be themed in `src/features/sites/workspace-sites.css` using the design slug, but this is optional.
- A template without forms needs no additional dashboard. For RSVP or registration, put the appropriate label in inbox only after implementing its form and testing the server-side enquiry allow-list, quotas, spam checks and owner/site isolation. The existing shared private inbox is scoped to a site, not shared across customers.

### 4. Register the template in Supabase with a **new migration**

Use `supabase/migrations/20261230095854_instant_sites.sql` as the baseline, specifically the constraint changes, seed block and commercial plan insert. Do not rerun or edit it. Create a new timestamped migration after the latest file. For the example above, the necessary changes are:

1. Extend `commercial_plan_catalog_template_check` and `billing_orders_template_check` to include `tpl_project_showcase_v1` while retaining every previous ID. Copy the current constraint definitions from the database or the latest migration; never drop existing IDs. Do not repeat the duration changes from the old migration.
2. Copy the `DO $seed$` block, replacing the VALUES list with just `('tpl_project_showcase_v1','Project Showcase')`. Keep the same schema, validation, unpublished-then-published registry sequence and blank starter fields. Both registry tables must contain matching ID, version 1.0.0 and content schema version 2.
3. Copy the `WITH added AS` plan insert, with just the row `('tpl_project_showcase_v1',30,99,25,1,'in-app',NULL,'standard',true)`. Keep the insert into commercial_plan_versions so checkout uses an immutable price snapshot.
4. Because the example is paid-only, extend the template exclusion lists in both `activate_site_template_trial` and `get_my_site_publication_entitlement`. Use their latest definitions (not the old full migration) and add this ID beside the existing paid-only IDs. Keep their permissions, security definer settings, search path and all other logic unchanged. If a design allows a trial, do not add it to these lists. If it allows multiple sites, add its ID to the exception list in `enforce_one_site_per_template`; otherwise do not change it.
5. A design with an inbox also needs to be added to the allow-list in `submit_public_site_enquiry` and given the correct enquiry limit in the plan. A design with no inbox must not be added. For personal or sensitive designs, add the ID to both the sitemap exclusion in `get_public_site_sitemap` and the noindex metadata list in `src/app/s/[siteId]/page.tsx`. A shared public link is not a secret or password-protected link.
6. Include the same commercial readiness verification at the end of the new migration. Check the database's actual applied migration history in the test project before applying. Do not hand-edit rows, delete old templates, or change existing paid entitlements to make a new template work.

If any of these definitions differs from the referenced migration, stop and inspect the current definition before making changes. Do not paste an old function over a newer security fix. This guide deliberately does not execute SQL against production.

### 5. Verify everything before making it available

```sh
npm run dev -- --hostname 0.0.0.0
```

Open http://localhost:3000 in Chrome. Sign in with a test account and check:

- Gallery: correct name, preview and cover, sample content visually separated from the customer's real draft.
- Create a draft: correct new site, editor fields and private preview on My Sites. Save/reopen and upload an image.
- Test checkout: correct price and duration, cancel and retry, successful test payment, publication and shareable link. A paid-only design must not publish before an eligible payment or owner grant. Test payments must not unlock production or generate affiliate commission.
- Expiry: public link pauses when access expires, and renewal restores it. Existing unrelated websites stay unchanged.
- Two different accounts: the other account cannot read the private draft, assets or inbox. Check the public link while signed out.
- Check mobile, desktop, dark and light modes, no horizontal overflow, keyboard and focus.

Run the automated checks (full PostgreSQL tests use a disposable local database):

```sh
npm run typecheck
npm run lint
npm test
node tests/instant.postgres.mjs
npm run check:all
```

The new design is exercised by the instant PostgreSQL test, which reads designs.json. Update intentional catalogue-count expectations if necessary, and add specific tests for new behaviour, rather than deleting failed tests. Inspect the results; do not ignore failed migrations.

### 6. Commit, review and release

```sh
git diff --check
git status
git add src/features/templates/instant/ src/features/sites/ supabase/migrations/ tests/
git diff --cached
git commit -m "Add Project Showcase template"
git push -u origin template/project-showcase
```

Only stage related files. Review and merge the tested branch into the deployed production branch. Before deploying code, apply the reviewed new migration to production after confirming a backup and the migration history. Then deploy the matching merge commit in Render and verify that login, creation, existing published websites, checkout and the new share link work. If hosting deploys automatically on merge, apply the reviewed compatible migration **before** merging. For rollback, hide the design from new customers without removing its registry or breaking existing published websites.

An entirely custom HTML template with a special calendar, booking system, separate business database, custom fields or different dashboard is a separate development task. Use the package route described above: a typed schema, validators, editor, public renderer, versioned migration and owner-scoped APIs. The shared instant-page route is the simplest safe option for manually adding a design.

## Customise each template's dashboard and enquiry functionality

This section is a developer guide, not a claim that every example feature is already implemented. Keep the shared platform navigation, theme, billing and authentication. Customise the content and actions *inside* each website's private dashboard. Do not create a global enquiries sidebar or combine different websites' responses.

### A. Understand what is already working

| Design | Current functionality | Possible dedicated dashboard (future work) |
|---|---|---|
| Birthday Surprise | Edit, preview, publish, share and renew in My Sites; no form | Optional link management only; no unnecessary enquiry dashboard |
| Digital Invitation | RSVP form; private guest-list inbox and CSV export | Attending / declined counts, total attending party size, guest search and check-in |
| Smart Registration | Registration form; private registration inbox and CSV export | Registered participants, team/organisation, approval or attendance status, capacity |
| Marriage Biodata | Personal introduction; no form | Optional link management; keep personal details private until published |
| Interactive Résumé | Portfolio and contact link; no stored responses | Optional link management; no dashboard unless a new feature requires one |
| Product Catalogue | Product-specific WhatsApp links; no internal contact records | Product enquiries, stock or orders only if a real intake and storage feature is added |
| ClassLink | Private admission enquiry inbox | Course/batch interests, follow-up stages and admission status |

The current inbox displays per-site active, unread, replied and archived counts, search, pagination, messages, contact actions and workflow updates. Instant templates with a non-empty `inbox` also have CSV export. A shared screen does **not** mean shared customer data. Its URL is `/dashboard/enquiries?site=<website UUID>`. Even two websites created with the same template must have different site IDs and separate responses.

### B. Find the exact files before customising anything

| File (relative to repo root) | Responsibility |
|---|---|
| `src/features/templates/instant/designs.json` | Set `inbox` to a meaningful label, e.g. Guest list; use an empty string when there is no inbox |
| `src/features/templates/instant/model.ts` | Generates the template ID and enquiry capability from the design |
| `src/features/templates/template-registry.ts` | `templateSupportsEnquiries()` reads the package capability |
| `src/features/templates/instant/page.tsx` | `Responses` renders RSVP/registration inputs and prepares the submission |
| `src/features/templates/template-renderers.tsx` | Draft and catalogue previews; do not submit real data here |
| `src/features/templates/published-template-renderer.tsx` | Published-site submission callback and retry/idempotency handling |
| `src/features/templates/public-enquiry-payload.ts` | Normalises the standard public payload |
| `src/app/api/public/sites/[siteId]/enquiries/route.ts` | Public submission validation and database RPC call |
| `src/app/dashboard/enquiries/page.tsx` | Server-authenticated per-site inbox, summary, filtered queries and data presentation |
| `src/app/dashboard/enquiries/enquiries.css` | Shared dashboard appearance |
| `src/features/sites/enquiry-filters.tsx`, `enquiry-actions.tsx`, `enquiry-message.tsx` | Search, workflow actions and message loading |
| `src/app/api/dashboard/enquiries/[enquiryId]/route.ts` | Owner/site-scoped message reads and workflow changes |
| `src/app/api/dashboard/enquiries/export/route.ts` | Owner/site-scoped CSV export; currently for instant designs with an inbox |
| `src/features/sites/workspace-sites.tsx` | My Sites' Open dashboard button |
| `src/app/templates/page.tsx` and `src/app/templates/[templateSlug]/page.tsx` | Gallery and preview's existing-site dashboard links |
| `supabase/migrations/20261221235000_public_skillbridge_enquiries.sql` | Original site_enquiries table and owner access policy |
| `supabase/migrations/20261225160000_site_enquiry_workflow_and_idempotent_intake.sql` | Workflow timestamps, summary and idempotent submission |
| `supabase/migrations/20261230095854_instant_sites.sql` | Instant template and public enquiry eligibility changes |

Earlier migrations are references only; inspect later migrations and the actual current database definitions before making a new migration.

### C. Level 1 — give a template its own dashboard presentation (no database change)

Use this if the template only requires the existing name, email, phone, message and generic workflow. For example, change Digital Invitation's heading to Guest list, the empty message to No RSVPs yet, and the action text to Refresh RSVPs. Reuse the existing inbox records, filtering and actions.

1. In the design definition, set `"inbox": "Guest list"` (or the appropriate label for your template). If enabling a form on a template that has no inbox yet, complete section D and the database eligibility work first.
2. In `src/app/dashboard/enquiries/page.tsx`, find the authenticated owner/site lookup and `selected`. Choose the presentation using `selected.template_id`, never a template ID supplied by the browser. For example, after the lookup, add a configuration derived from the stored ID:

```ts
const isInvitation = selected?.template_id === "tpl_digital_invitation_v1";
const isRegistration = selected?.template_id === "tpl_smart_registration_v1";
const wording = isInvitation
  ? { title: "Guest list", singular: "RSVP", plural: "RSVPs", empty: "No RSVPs yet" }
  : isRegistration
    ? { title: "Registrations", singular: "Registration", plural: "Registrations", empty: "No registrations yet" }
    : { title: "Enquiries", singular: "Enquiry", plural: "Enquiries", empty: "No enquiries yet" };
```

3. Use the configured labels in the heading, buttons and relevant empty states. Keep the website name visible. Preserve all loading/error states, pagination, privacy checks, search and accessibility labels.
4. For different card/table layouts, extract display-only components into template-specific directories, e.g. `src/features/templates/instant/digital-invitation/guest-list.tsx` and `src/features/templates/instant/smart-registration/registration-list.tsx` (proposed new files). Pass them only the already authorised site and response rows. Select the component by the verified template ID on the server. Keep shared action components where the behaviour is identical.
5. Scope styles to the new component class. Follow platform theme tokens and check mobile/desktop. Do not hardcode background and text colours that break dark mode.

This changes appearance and terminology, not what the database stores. Do not relabel the generic Replied metric as Attending or Approved; those meanings are different. Do not compute total counts from the current 25-row page.

### D. Level 2 — add real template-specific fields and actions (requires code and a migration)

For a meaningful RSVP dashboard, define and store an attendance enum (attending/declined) and integer party size, rather than guessing attendance by searching arbitrary message text. Today the instant form sends those values as a formatted `message`, and registration sends a team/organisation note as text. The shared inbox and CSV do not have dedicated structured columns for them.

Example requirements:

| Template | Visitor submits | Owner dashboard should show/do |
|---|---|---|
| Invitation | Name, phone, attendance, party size, consent | Attending and declined response counts, sum of attending party sizes, guest list and optional check-in |
| Registration | Name, contact, organisation, consent | Total registrations, details, search, optional approval and attendance workflow |
| Competition registration (new) | Participant/team, contact, event/category, consent | Entries by category, verified registrations, export and attendance |

Implement all the following together, in a separate test branch:

1. **Data design:** write down required fields, max lengths, allowed values, duplicate rules, default states, capacity limits and which actions the owner may perform. Personal data is private. For invitation, distinguish one RSVP from party size; declined means party size 0. For registration, submitted, approved and attended are separate statuses.
2. **Public form:** adapt `instant/page.tsx` or add a dedicated component under the template's directory. Keep preview submissions simulated. Do not collect real responses on draft/preview pages.
3. **Payload and API:** if adding new structured keys, update the payload normaliser, published renderer and public API's strict allow-list, type/size limits and server validation together. The current endpoint rejects unknown keys. Validate the template from the database, not from public input, and derive ownership from the site on the server. Never trust a caller-provided owner ID, attendance count or approval status. Keep the existing origin check, consent, spam/rate limits, submission UUID, entitlement, deletion and publication checks.
4. **Database:** create a new timestamped migration. One option is a template-specific detail table linked to each existing enquiry, with an enquiry/site/owner relationship enforced by foreign keys or validated database constraints. Add dedicated typed fields and indexes; restrict access with RLS and narrow grants. For example, `invitation_rsvp_details` could store `enquiry_id`, `site_id`, `owner_id`, `attendance`, `party_size` and a nullable owner-only `checked_in_at`; these names are a proposed schema, not existing tables. Enforce the attendance/party-size relationship in the database. Keep the shared enquiry contact/message history intact. Use a reviewed migration to update the latest `submit_public_site_enquiry` RPC or add a narrowly scoped template intake RPC that enforces the same controls. Insert the base response and structured detail atomically and maintain idempotency and quotas. Do not allow anonymous direct SELECT/INSERT to private records, and never put a Supabase service-role key into a client component.
5. **Dashboard reads and summaries:** in the existing authenticated page, fetch the extra data only for the selected, verified template/site and owner. Use a scoped server RPC for aggregate counts across the full dataset, with deterministic pagination for the list. Do not show unavailable statistics as zero. For existing legacy responses without typed data, label them as unclassified unless a validated, reversible backfill determines the values. Do not infer data from unstructured visitor text without validation.
6. **Owner actions:** implement a separate authenticated, same-origin API for new actions (approval, check-in etc.) or a carefully extended route. Validate action transitions and target record ownership, site ID and template ID in the API and RPC. Use returned confirmed state, handle duplicate clicks/idempotency and errors; avoid optimistic entries that incorrectly look approved or paid.
7. **CSV:** extend the existing export with template-specific columns, or create a dedicated scoped export. Preserve ownership checks, pagination, private/no-store caching and spreadsheet formula escaping. Never export other sites' data, even when the user owns them.
8. **Eligibility:** if this design newly accepts public responses, enable its manifest capability and add its exact template ID to the database intake allow-list. Configure its commercial enquiry quota/plan versions using the existing instant-site migration as a reference. Do not grant publishing access or reset a quota to make form submissions work. Keep expired, paused, deleted and draft sites unable to accept live responses.

### E. Level 3 — build a completely separate dashboard when a template needs its own system

For bookings, member management, orders or other workflows that cannot be represented as an inbox, use a dedicated feature. The retained Gym Manager is an example of this architecture: `src/app/dashboard/sites/[siteId]/gym/page.tsx`, `src/features/gym/gym-workspace.tsx`, and `src/app/api/gym/[siteId]/route.ts`. This is an architectural reference, not a template to re-enable or copy blindly.

For a new custom dashboard, use a route like `src/app/dashboard/sites/[siteId]/manage/page.tsx` (proposed; not currently implemented), a feature-specific component, scoped API endpoints, and appropriate tables/migrations. In the server page, first authenticate and verify the owner, site UUID and exact supported template before rendering anything. The following is an illustrative gate for a future invitation manager; it is not a complete dashboard:

```tsx
import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth/require-user";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function ManagePage({ params }: {
  params: Promise<{ siteId: string }>;
}) {
  const user = await requireUser();
  const { siteId } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(siteId)) notFound();
  const db = await createClient();
  const { data: site, error } = await db.from("sites")
    .select("id,name,template_id")
    .eq("id", siteId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) throw new Error("Could not load this website.");
  if (!site || site.template_id !== "tpl_digital_invitation_v1") notFound();
  // Check deletion/access policy for this feature, then fetch only this
  // site's owner-scoped records and render the real dashboard component.
  return <h1>{site.name} — Guest list</h1>;
}
```

Implement the full server-side access policy and real feature data before exposing the route. Apply the same checks to **every** API, aggregate, export and mutation; the page's check alone is not security. Keep historical customer data and access/retention rules intact. Add the dashboard link in My Sites and any existing-site buttons in gallery/detail; preserve normal editor, billing and legacy routes. The public editor/renderer and dashboard should share the stable template identity, not a display name. Do not place one new dashboard link in the global sidebar.

### F. Verify the template's dashboard before shipping

Use a separate test Supabase project and Razorpay Test credentials. Create two different accounts, and (where the design permits) two sites of the same template under one account. Test:

- Submit a response on published site A, see it in A's dashboard and export, not in site B or another account.
- Change route UUID, enquiry UUID, template ID and action arguments manually. Unauthorised reads/updates/exports fail; never show an empty successful response as proof of proper access control.
- Public draft/preview, expired, paused and deleted sites cannot create real responses.
- Validate malformed inputs, invalid statuses, consent, duplicate/retried submission, rate limits and quotas.
- Check summaries against the full dataset, including archives, pagination and legacy rows; verify search, filters, export and confirmed workflow changes.
- Verify desktop/mobile and both themes, keyboard accessibility, loading and error states. Keep existing templates, payments and affiliate flows unchanged.

Run from the repository root:

```sh
npm run typecheck
npm run lint
npx vitest run tests/enquiry-workflow.test.ts tests/enquiry-query.test.ts tests/enquiry-pagination.test.ts tests/public-enquiry-payload.test.ts tests/public-enquiry-route.test.ts tests/theme-and-enquiry-ui.test.tsx
node scripts/test-site-enquiries-postgres.mjs
node tests/instant.postgres.mjs
npm run check:all
```

Add template-specific tests for new validation, RLS, aggregate calculations, export and mutations. Existing tests cover the baseline, not the hypothetical new features above. Apply reviewed new migrations to the test project, then release compatible migrations and code as described in the preceding release section. Do not copy production personal information into the test project.

**Rule of thumb:** changing words and styling uses the current dashboard; changing actual fields, counts or actions requires backend and database work; an independent business workflow deserves its own site-scoped manager.

## Birthday Surprise 1.1.0 (feature branch)

The dedicated birthday renderer lives in `instant/birthday-page.tsx`, its editor in `instant/birthday-fields.tsx`, schema in `instant/birthday-model.ts`, and scoped styles in `instant/birthday.css`. Retain template ID `tpl_birthday_surprise_v1`. The 1.1.0 package adds optional fields to the existing schema, so legacy documents and immutable 1.0.0 publication snapshots remain readable. Customer photos are site-scoped asset IDs; use the existing upload and published asset authorization, not base64 or remote URLs. Notes (up to six) and memories (up to six plus cover) are opt-in. Gift intro, cake and music are configurable; music is user-triggered. Visitors never receive editor controls or an export bypass. No response inbox is needed for this personal gift template.

The migration `20261231071538_birthday_surprise_studio.sql` registers the immutable new version, advances compatible draft pointers, preserves old publications/plan history, and sets starting plans to ₹29 for 3 days and ₹59 for 7 days (no trial, no automatic renewal). All prices are controlled by the database catalogue. Apply the migration in staging first using the recorded workflow. Before production promotion, coordinate the registry version change with code deployment: old code cannot create new birthday drafts against the 1.1.0 registry. Verify both old links and new checkout. Do not run this migration again if its connector-generated version has already been applied.
