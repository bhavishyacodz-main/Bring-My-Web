# BringMyWeb editable field SDK

## Author a reusable page

Use an approved native layout or convert supported HTML. In the owner studio, choose **Analyze editable content** to see candidate types and broken references. Review any lost interactions before accepting adaptation. Under **Map editable text**, select a text block and choose **Edit separately**, **Use another field**, or **Keep fixed**. Save a private version and try editing its preview before listing.

```html
<section data-bmw-group="Cover">
  <h1>For <span data-bmw-field="recipient" data-bmw-label="Recipient name"
    data-bmw-type="text" data-bmw-required data-bmw-maxlength="60">Meera</span></h1>
  <p>Dear <span data-bmw-bind="recipient"></span>,</p>
  <p data-bmw-field="letter" data-bmw-label="Your letter">Thank you for being here.</p>
  <div data-bmw-repeat="coupons">
    <p data-bmw-field="coupon-one">Movie night</p>
    <p data-bmw-field="coupon-two">Sunday breakfast</p>
  </div>
  <small>Signed for <span data-bmw-bind="recipient">Meera</span></small>
</section>
```

- Declare each field once per page. Use a lowercase letter followed by lowercase letters, digits, underscores or hyphens, up to 64 characters. Reserve constructor and prototype.
- Bind only plain text leaves. An empty target inherits the definition. If a target has text, it must exactly match. Unrelated matching strings remain independent. Give each translation or grammatical variant its own field.
- Labels have a 60-character limit and groups have a 40-character limit. A group on a container applies to descendants. Repeat marks a fixed collection with a group fallback. It does not generate new items.
- Required accepts an empty attribute, true or false. Max length uses browser textarea UTF-16 units, from 1 to 1600. Leave required fields incomplete only while drafting.
- Version 2 JSON uses fieldId, bind, label, group, required, maxLength and editable. A bound copy stores identical text and inherits validation from the definition. Only definitions count as customer fields. The existing 300-node and 256 KB package limits still apply.
- **Download page field map** exports version 1 text metadata with IDs, defaults, rules and target paths. Explicit IDs survive changes in order. Auto IDs and target paths are scoped to one layout revision. Never apply positional IDs to a new revision.
- The current editor saves native layout snapshots through the existing site draft workflow. The manifest is derived from the layout. It needs no separate database write. Keep the source listing and each customer's snapshot independent.

## Owner sandbox only

After the document loads, inline scripts can read explicit values inside the sandbox.

```js
window.addEventListener("bmw:fields-ready", () => {
  document.querySelector("#greeting").textContent = window.BMWFields.get("recipient") ?? "";
});
```

This reads the original HTML defaults. It provides no parent write operations, customer credentials, network permission or persistence. Treat scripts as untrusted. Adaptation omits them. For an interactive listing, choose a supported native widget or keep the design private until an approved isolated runtime supports it.

## Reuse one uploaded photo

```html
<img data-bmw-field="logo" data-bmw-type="image" alt="Company logo">
<img data-bmw-bind="logo" alt="Footer logo">
```

Add an optional licensed public HTTPS src to the first image. Leave the copy without src. Use a unique slot name starting with a lowercase letter and containing up to 40 lowercase letters, digits or hyphens. Avoid constructor and prototype. Text and image IDs must be distinct in HTML. Each named photo counts once toward the eight-slot limit. The cover stays separate.

In native JSON use a photo with slot on the definition and photoRef on a copy. No slot or defaultImageUrl belongs on a copy. In the owner mapping panel, select another photo to share its default and upload, or separate a copy to create a new slot with the current default. The exported images array lists named slots and their target paths. Only share photos on the same page. This does not link menu items, videos or backgrounds.

## Compatibility boundaries

The analyzer reports markup and naming hints. It cannot infer private business logic or reliably map generated UI. Images, links, forms, colours and menus still use their dedicated native controls. Audio, video, arbitrary scripts, dynamic collection editing, cross-page references and general-purpose backend actions are outside the text manifest.

A future executable package needs an immutable version reference, separate customer values and a separate untrusted origin without platform cookies. Serve approved assets under a restrictive response CSP and sandbox. Validate operation, origin, frame, session, capability, schema and rate at the bridge. Resolve ownership, site identity, published version and access on the trusted server. Keep existing entitlement and public asset checks authoritative. Do not expose an owner preview as a published route.

## Local verification

Run the field-mapping Vitest suite and `node tests/field-mapping.browser.mjs` with Playwright Chromium installed or CHROMIUM_PATH set. The browser test uses local sample data and an in-memory snapshot round trip. Hosted draft saving, entitlement checks and visitor access require separate staging acceptance.
