# Owner template studio · testing

Use the testing clone on branch feature/template-engine-v2 and BMW-Staging gybhwscrnbzalhrgvgqi. Migration 20261231083637_owner_studio_designs.sql was applied on staging as 20261231084100 (bmw_staging_20261231083637_owner_studio_designs). Do not reapply it. Production has not been updated.

1. Sign in as owner and complete verification. Open /dashboard/owner/templates. Select a starter for a quick test or open the conversion instructions, copy the prompt and send it with your HTML to ChatGPT. Use fictional data. Never attach secrets.
2. For native packages save the raw JSON as design.bmw.json (up to 60 KB) or paste it and select Validate & preview. No Markdown fences. No raw HTML, scripts, archives or remote resources. Correct errors with the same prompt and the error message.
3. Edit the defaults and palette. Check the preview. For registration, fill in the test form and verify the test inbox. Preview responses are local and reset when you reload. Use only demo data. All package defaults become customer content and may become public.
4. Select **Save private version**. Review the saved design, click **Publish to gallery** in the status bar and confirm. Select **View published design**. To resume later, open **Saved versions** and filter by **Private**. Publishing lists that saved version in the gallery. It does not publish an individual customer's site. Hide it to stop new drafts. To replace or roll back, hide the current listing and publish another saved version with the same slug. Existing sites keep their saved settings.
5. On /templates create a site from the listing. Check prefilled details, edit, refresh, upload a cover and preview. Verify the base plan and use only Test checkout in staging. Check the published link in another browser. Submit synthetic responses and confirm the correct site receives them and another account cannot access them. Hide test listings when finished.

The six bases are Birthday Surprise, Digital Invitation, Smart Registration, Interactive Résumé, Marriage Biodata and Product Catalogue. Their native editing tools, checkout plans, quotas, inbox rules and My Sites names apply. Prices are shared across each base. Changing a base price affects all its designs. No per-design price override. Birthday has fixed field labels. Registration supports up to five extra questions checked by the browser, sent as labelled text in the standard message field. They are not independent verified columns. Never use this for sensitive records. New layouts, backend actions, native components or independent plans require engineering work. The public creator marketplace is disabled.


## Profile and WhatsApp menu packages

Use the current prompt from the console. Old prompts only know three bases. A package describes supported content and interactions. Never execute an uploaded script. The public gallery and existing customer sites use the same hosted app. Deploy the engine once before using the new package types in another environment.

- Resume Studio is already a starter. Select it, change layout, spacing, accent and sections, then save. For the supplied standalone builder, Export JSON without a photo. The studio can read that export directly (60 KB file limit). It omits phone, email, photo and disabled projects or certifications. Remove real names, links and other personal details before sharing any template. Published sites can print using the browser. A customer can add a photo and contact details from the site editor. Download JSON in the owner studio exports the design package, not a customer's private draft or standalone HTML.
- Personal Profile reuses the same sections and layouts for biodata and portfolios. Each of up to ten sections can have fifteen entries. Move sections and entries or remove unwanted ones.
- WhatsApp Food Menu uses Product Catalogue. Set table service, delivery or both. Add up to 80 dishes with categories, descriptions, whole-rupee prices and availability. In the actual site editor set a public WhatsApp business number including country code (digits only). After publishing, open the public menu and select Menu QR, then Download QR. Scan it from another device before printing. A QR opens the website and requires a working published URL. Tables are entered manually.
- Preview only shows the order summary. On a published site, the customer reviews the subtotal, opens WhatsApp and taps Send. The restaurant must check items, pricing, availability, delivery fees and acceptance. No payment, order tracking, inventory reservation or delivery confirmation occurs. No customer delivery details are stored in the BringMyWeb database by this cart. The details are passed in a WhatsApp link on continuing.
- One site per base applies for résumé, biodata and catalogue. A new listing does not replace an existing customer's site. Use an unused test account if necessary. No new database migration is required for these additions after the original studio migration.

## Custom layouts in V2

On the testing branch open /dashboard/owner/templates. Try After Hours and The Sunday Table first. For your own design, expand **Convert with ChatGPT**, choose **Custom HTML layout**, copy the prompt and attach a sanitized example to ChatGPT. Upload the resulting .html file or paste the HTML. Click **Validate & preview**. If validation fails, send ChatGPT the error and the same prompt. Check the actual mobile and desktop previews before saving. Only the supported subset of HTML and CSS is converted. No uploaded JavaScript runs.

For a quick menu test paste this example.

```html
<title>My Cafe</title>
<section style="padding:6%;background:#fff5dd;color:#312015">
  <h1 data-label="Restaurant">My Cafe</h1>
  <p>Fresh today</p>
  <div data-bmw="menu"></div>
</section>
```

Expand New item and enter a dish and price. Configure table or delivery options. Open the menu, add items and check the subtotal. Set the restaurant number in the customer site editor before publishing a real menu.

The importer accepts up to 60 KB, 150 elements, 50 text fields and 12 levels. Use one optional cover slot and at most one interactive slot. Replace menu with registration for a signup form or rsvp for an invitation. Omit the interactive slot for a static layout. Static pages use Smart Registration plans. Each design inherits its base pricing and site limits. Existing designs remain usable. Before returning to a V1 server, hide V2 listings and check compatibility of any sites and saved drafts that already use V2.

Publishing a listing affects only the connected environment. Keep production and testing credentials separate. Deploy the compatible engine before transferring approved packages to a different environment. No additional database migration is required on staging for V2.

## Choosing a category for Levels 1–3

Use **Browse by purpose** for eight additional starters or import a design. Select **Gallery category** under **Personalize** before saving a private version. Publish it to make the design available in the corresponding collection. To recategorize a listing, open it, change the category, save another private version and replace the old listing. Existing customer sites retain their snapshots.

| Collection | Categories | Available behavior |
| --- | --- | --- |
| Personal & occasions | Birthdays, invitations, memories, profiles, student projects | Birthday interactions, guest replies, printable profiles and custom pages |
| Forms & tools | Registrations, feedback, applications | Identified form responses with up to five extra questions in the site's registration inbox |
| Small business | Food, products, services, portfolios, tuition | WhatsApp menus, catalogues and contact requests |

Older packages get a default category based on their base. Imported static HTML defaults to Student projects, so pick its intended category before publishing. New packages may optionally include a topic from src/features/designs/categories.ts. The topic controls discovery and form wording. The base controls storage, site limits, billing and supported interactions.

For an acceptance check, save Photography Enquiry under Services & enquiries. Confirm the private version is absent from the customer gallery. Publish it, open Small business, search for photography, preview on mobile and return to the same results. Create a test site, submit a fictional enquiry on its published test link and verify it arrives only in that site's inbox. Hide the test listing afterwards.

Feedback includes the respondent's name and phone. A waitlist or photography request needs manual follow-up. These forms do not provide anonymous feedback, secure voting, file submissions, automated marking, certificate generation, automatic attendance or guaranteed bookings. Do not advertise those features based on a category alone.

## Starting from a blank design

The upload field comes first. Try this original layout directly in **HTML or template JSON** and select **Validate & preview**. No starter selection is needed.

```html
<title>Honey and Rye</title>
<section style="background:#244177;color:#ffffff;padding:8%">
  <small>BAKEHOUSE / 12</small>
  <h1 data-label="Shop name">Honey and Rye</h1>
  <p>Fresh sourdough for Sunday</p>
</section>
<div data-bmw="cover"></div>
<div data-bmw="registration"></div>
```

For an enquiry page select Small business → Services & enquiries and configure questions before saving. For a WhatsApp cart, replace the registration slot with a menu slot, configure the items and select Food & QR menus. Upload the actual photo in the customer's editor.

The editor shows Content, Design, Menu and Photo when applicable. For imported text, tap it in the preview to jump to the corresponding field. Under Design choose a text block, set its typography or adjust six-digit hex colours. Use Preview on a phone, or Full width and Phone on a desktop. Quick edit in the gallery opens draft actions. Preview design opens the detail page.

For a completely different layout use supported HTML and simple CSS. External stylesheets, media queries, arbitrary scripts, custom links, raw input elements and additional backend actions require conversion or engine work. Use the native birthday or résumé package for those built-in interactions. Check that every required interaction survives conversion before publishing.

## Guided editing and direct HTML adaptation

The customer editor now has three steps. Content shows the editable text and required details. Customize shows only the available design, photos, notes or menu settings. Review shows validation and save status before the existing publish or checkout action. Customers can return to earlier steps without losing saved changes. On phones, toggle between editing and preview; on desktops, use the adjacent live preview.

Try Validate & preview first. If a raw HTML file is incompatible, select Adapt incompatible HTML. The browser can read up to 5 MiB of source HTML and translate supported inline CSS, simple stylesheet selectors, and limited max-width responsive rules into the existing safe layout format. It never runs uploaded JavaScript. Inspect the reported changes and live preview, acknowledge any losses, then save a private version. Publish from the owner's template library only after checking the result. No AI service is required for this conversion.

Adaptation does not remove the final package limits (150 elements, 50 text fields, 12 levels and the existing request size limit). It is not a general website runtime. External scripts, external assets, unsupported CSS, links and arbitrary forms may be removed. Only supported native slots provide working forms, WhatsApp menus and cover uploads. Large generated exports may need simplification first. The supplied large Framer export exceeded the layout limit during testing. New backend capabilities still require engine work. Existing pricing and publication checks are unchanged.

### Large HTML files

The browser accepts HTML source files up to 5 MiB (5,242,880 bytes); converted packages still have a 60 KiB limit. Source bytes are not stored or sent to the server. If whole-page adaptation fails, use **Import part of this page** to select a heading-based section, then review the explicit omission report. This is a smaller starting point, not a full faithful import. The **What customers can edit** summary lists the detected text and colour controls, cover and native interaction availability. Text and supported typography are editable; original JavaScript, arbitrary structure, and external assets are not. Do not publish a design until it is yours to distribute and the preview and interactions meet your requirements.

## Template SDK V1 (first compatible package release)

In the owner studio, open **Create with any AI · Copy master prompt**, choose **Template SDK V1**, then **Copy prompt**. Attach your owned or licensed source HTML to your preferred AI and ask for a single `template.bmw.json` file. Upload that file or paste the JSON. An optional ZIP envelope can contain exactly one `template.bmw.json` or `template.json` (standard stored or deflated archive, no extra files, encryption, or streaming descriptors). The database and request limits remain unchanged. For an easy test, choose **Try SDK example**, inspect the motion, Content and Design fields and save a private version. Do not publish a package with missing functionality or third-party assets you cannot distribute.

SDK V1 extends the existing validated custom layout format, including per-text group labels, fixed text, required text and numeric keyframe animations. Up to eight frames per animation, bounded duration, delay, translations, scale, rotation, opacity and repeat count. Reduced-motion preferences disable these effects. Native menu, RSVP and registration integrations remain available. Review requires essential editable text; the application publication API also checks required fields. Existing native templates and V2 layouts remain compatible.

This is not a raw HTML/JS runtime, and ZIP imports do not support arbitrary CSS, JS or assets. The SDK is deliberately declarative and finite. Multi-image asset packages, arbitrary scripts, larger limits, independent pricing, additional backend integrations and database-level enforcement of SDK-required text are separate future work. Do not assume that a complex third-party export can be faithfully preserved by the prompt.

### SDK V1.1 — reusable links and image slots

Existing packages remain valid. The master prompt now describes up to eight named
photo slots in addition to the legacy cover. Photos are uploaded per customer site,
not embedded in the gallery template. They use the existing private asset checks
and storage quotas. Named anchors, HTTPS, mailto, tel, and catalogue WhatsApp
message actions are supported. The Content panel exposes external link destinations;
the Photo panel exposes each named slot. The SDK supports local relative/absolute/
sticky positioning, constrained z-index and blur, but never fixed overlays or
arbitrary scripts. Test external links on a published test site; preview suppresses
external navigation. HTML adaptation still omits source links. Multi-page routing,
native per-dish photos, uploaded font files and advanced JS widgets are not included.

### SDK V1.2 — native product catalogue

The optional menu design object controls list, grid or compact cards; button and
card colours, corner radius, initial menu visibility and category filters. Each
item can have an optional text badge and stable ID. Existing packages are accepted;
legacy dishes acquire deterministic IDs during loading. The customer's Menu panel
allows individual product photos, editing, reordering and removal. Photos are
site-owned assets (subject to existing storage limits), not downloadable gallery
package assets. Removing a product also removes its photo reference from the draft.
The cart and WhatsApp confirmation are unchanged. Owner template package previews
have no uploaded customer photos. No new database migration is required.

### SDK V1.3 — multi-page websites

Existing layout is the Home page. Add up to five additional pages using the
optional `pages` array (each: slug, title, optional description, layout). A page
link uses `{ "tag":"a", "text":"About", "page":"about" }`; the slug "home" links
to the original public route. Publishing creates one immutable website
snapshot and its routes under /s/{publicSlug}/{pageSlug}. Each subpage uses the
same entitlement/publication lookup, approved asset manifest and native enquiry
endpoint. Unknown pages return 404, and each page has canonical URL and its own
title/description. The page picker in the owner and customer studios switches
both fields and live preview; page title/description can be edited. The package
limit stays 60 KiB, with a maximum of 150 nodes and 50 editable texts per page.
One native form/menu, one legacy cover and eight named photo slots across all
pages. No arbitrary relative paths, nested pages, shared dynamic navigation,
or independent backend per page. Raw HTML import remains single page.

### SDK V1.4 — larger packages and easy colour presets

Current (supersedes earlier limits): 256 KiB compact JSON, 384 KiB single-JSON ZIP,
5 MiB original HTML source, 300 nodes / 100 text blocks / 16 levels per page.
Deploy the package-capacity migration before publishing this version. Existing
packages remain valid. Selected palettes are applied site-wide via seven allowed
CSS tokens. New AI-generated packages should define 5–10 coordinated presets;
legacy layouts with literal colours retain those colours. Individual typography
and literal colour controls stay collapsed under Advanced. Built-in DM Sans and
Fraunces fonts are self-hosted under their included OFL licenses; no custom
font-file upload or external font loading. Declarative drawer, gallery, carousel
and lightbox are supported using platform widgets. Hover and scroll reveals are
bounded and respect reduced motion. The sitemap migration adds subpage URLs from
the existing entitlement-gated sitemap; private invitation pages remain excluded.

### SDK V1.5 (draft and media)
Use the SDK master prompt for the updated contract. A section link such as `#menu` is normalized to `#sec_menu` internally to match the shared draft validator. The anchor still uses `menu`. Validation now checks the seeded draft before saving and reports the affected paths. Existing canonical links are unchanged.

A cover, named photo, or native menu item may specify `defaultImageUrl` with an approved existing public HTTPS image. Do not embed images or use private/signed URLs. The owner must confirm reuse permission on upload. The browser loads remote defaults with no referrer; no server-side image fetching or Supabase storage copy is performed. Remote hosts can receive visitor IPs, restrict use, or remove images; upload a customer-owned replacement to avoid this dependency. Customer uploads take priority and removing the replacement restores the default. The original HTML adapter can keep the cover plus up to eight named photos. Arbitrary media files, script execution and durable owner-managed template image storage are not included.

### SDK V1.6 (modular forms)

A custom v2 layout may declare 1–3 named forms, each with up to eight
custom fields. Place each form exactly once using a registration slot with
the matching `formId`. A catalogue can also retain its native menu and
WhatsApp cart. Each response includes a stable form identifier and its
title in the existing private enquiries inbox and CSV export. The visitor
provides name, phone, optional email and consent. Supported fields are
text, textarea, email, date, number, select, radio and checkbox. The server
validates answers against the published package; preview responses are
local only. Existing legacy single-slot packages remain compatible.
Apply the modular studio forms migration before enabling catalogue form
submissions in a deployed environment. Arbitrary scripts, payments, file
uploads, conditional logic and separate form-specific databases are not
part of this release.

### SDK V1.7 — commercial listings and additional widgets

1. Open **Owner dashboard → Templates**, use the current SDK prompt, upload
   the generated JSON (or supported HTML), and validate.
2. Confirm the listing name, description, creator, category, and your right
   to distribute its design and default images. Review the imported image
   URLs and replace unavailable images with authorized public HTTPS images.
3. Optionally set prices for the active publishing durations. Save privately.
   Private entries remain visible in the owner library after a reload.
4. Test the preview and editor, then select Publish template. The public
   listing shows the creator, description, supported features, prices and
   usage/support guidance. Publishing a listing does not publish a customer site.
5. Use **Owner dashboard → Pricing** to change the price for an individual
   listing and duration with an audit reason. Existing pending orders retain
   their original price; future checkout uses the latest approved price.

New imported sites bind to the listing ID when created. Older sites without
that binding retain family pricing; do not guess which listing they use.
Exact duplicate packages, duplicate listed names and slugs are blocked at
publication. This does not identify visually similar or modified designs.
Previously listed designs are grandfathered; old private designs must be
resaved with a rights confirmation. Existing account limits still apply.

Native menu items can declare up to eight variants and eight add-ons per item.
A variant is a full item price; add-ons are supplementary. A cart line has one
configuration per dish; remove it to change the choices. WhatsApp sends an order
request, not a guaranteed order or payment. Tables, accessible tabs, named
icons and numeric counters are also available through the declarative layout.
No arbitrary scripts or external font resources are executed.

Before enabling these changes on a hosted environment, apply the migration
20261231211557_studio_listing_commercial_controls.sql along with earlier pending
migrations. Verify real authentication, media replacement, customer checkout,
affiliate attribution and publication in that environment. Confirm actual
merchant terms, privacy disclosures and cookie requirements before live launch.

See [Editable text SDK](editable-fields.md) for linked fields, owner mapping and the sandbox read API.
