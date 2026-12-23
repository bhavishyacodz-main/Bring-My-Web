# BringMyWeb v1.0 — commercial launch specification

Status: pricing values below preserve the previously selected v1.0 commercial model. Legal and merchant sections remain approval gates; this document does not authorise live payments or public launch.

## Product promise and free account

**Create for free. Edit for free. Pay only to go live.**

- Free account with no expiry.
- One website per available template per account; duplicate template websites are preserved for customer review and are not silently deleted.
- BioStudio, My SkillBridge and Gym Membership Manager are registered launch templates; RentAnything remains paused and unpublished.
- Editing, saving and private preview are free. Public publishing requires a paid entitlement, an active account-wide complimentary override, or the template's one-time 24-hour first-publication trial.
- The 24-hour trial is independent per template and account, starts atomically with the first successful publication, requires no owner approval, and cannot be redeemed after a paid or complimentary first publication.
- Trial redemption and first-publication history survive website deletion. Deleting/recreating a website does not reset eligibility.
- No automatic renewal.

## Plans and standard pricing

| Plan | Template | 7 days | 30 days | 90 days | 180 days | 365 days |
|---|---|---:|---:|---:|---:|---:|
| Essential | BioStudio | ₹79 | ₹199 | ₹499 | ₹899 | ₹1,499 |
| Business | My SkillBridge | ₹129 | ₹349 | ₹899 | ₹1,599 | ₹2,799 |
| Business Pro (paused; not customer-visible or purchasable) | RentAnything | ₹199 | ₹599 | ₹1,499 | ₹2,699 | ₹4,999 |

Reference monthly prices: BioStudio ₹199/30 days and My SkillBridge ₹349/30 days. RentAnything ₹599/30 days is retained as a future-release reference only; it is not currently available to customers.

## Discounts and owner-issued offers

There is no automatic first-purchase discount in the current launch catalogue. Checkout charges the full standard price shown above for every template and duration. A separate, individually issued owner offer may apply only when it is explicitly present, valid, eligible for that customer/site and reserved by the server. Owner offers do not change the published standard-price table and must never be implied in public marketing or shown as an automatic entitlement.

## Entitlement reference

| Template | Storage | Traffic | Template/business limits | Support |
|---|---:|---:|---|---|
| BioStudio | 100 MB | 5 GB | 50 products/services | Standard |
| My SkillBridge | 250 MB | 10 GB | 30 courses, 20 faculty, 500 enquiries | Standard |
| RentAnything (paused) | 500 MB | 20 GB | 30 vehicles, 20 drivers, 1,000 enquiries, 300 bookings | Priority |

Hosting and HTTPS are included for all paid publishing plans. Confirm these values against the current server-side catalogue and database seed before accepting payment; the customer-visible catalogue, checkout amount, saved entitlement snapshot and enforcement limits must match exactly.

## Refund and cancellation — approval required

The current implementation accepts customer refund requests within three days of successful payment, and the public pricing page discloses that request window; requests are reviewed individually and submission does not guarantee approval. This implementation is not a substitute for the authorised merchant's final policy approval. Before live payments, the operator must explicitly approve and define:
- when the three-calendar-day window starts (payment, activation or publication);
- eligibility after publication, usage, renewal, or partial service delivery;
- failed activation, duplicate charges, unauthorised payments and provider errors;
- whether cancellation stops future access or only future renewal (there is no automatic renewal);
- request channel, required evidence, review owner and response/processing timelines;
- treatment of provider fees, taxes and partial refunds;
- the escalation/grievance process and any statutory consumer rights.

Current payment implementation supports customer refund requests within the disclosed three-day window and owner review; the owner manually initiates refunds in the matching Razorpay mode and the app verifies the provider's processed refund before recording completion. Automated refund initiation is not enabled. Do not promise a processing timeline or treat this implementation as final merchant/legal approval; the responsible adult merchant must review applicable Indian consumer and tax requirements before live payments.

## Merchant, tax and support — approval required

- Public brand: BRING MY WEB / BringMyWeb.
- Proposed support email supplied: bringmyweb.hq@gmail.com. Verify that an authorised adult monitors it and can respond before publishing it.
- The supplied personal name is not proof of a registered legal entity or authorised merchant identity. The adult merchant/account holder must verify the exact legal name, business form, address, bank/settlement ownership and Razorpay merchant approval.
- GST registration/treatment, whether prices are tax-inclusive, invoice/receipt fields, invoice issuer identity and tax disclosures must be confirmed by the responsible operator/accountant.
- Publish only verified support and grievance contact details and an achievable response target.

## Privacy and terms — not finalised

Do not publish boilerplate as a final policy. Before public registration, the responsible operator must approve:
- data categories and purposes, including account, site content, uploaded media, enquiries, bookings, payment references, security logs and support messages;
- each processor/subprocessor and relevant cross-border processing;
- retention periods for each data category, including financial records and backups;
- access, correction, export, deletion and grievance-request procedures;
- lawful basis/consent language, cookies/analytics disclosures, security incident handling and children's eligibility/guardian requirements;
- service availability, customer content responsibility, suspension/termination, publishing expiry, liability limits, governing law and dispute process.

Account deletion must not be promised until the financial-record retention and customer-data deletion process is approved and implemented. Website deletion currently has a reversible grace period; it is not evidence that all backups or financial records are immediately erased.

## Live merchant verification gate

Live activation is an operational action for the authorised adult merchant/account holder. It requires verified Razorpay merchant approval, matching live key pair, separate live webhook secret, approved settlement configuration, production Supabase project, owner MFA AAL2, a controlled live payment and verified refund reconciliation. No credentials, merchant identity, payment or live activation are supplied by this document.
