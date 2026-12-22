# RentAnything first-launch operations setup

RentAnything is a customer-operated rental workflow. Publishing a website does not by itself activate booking intake. The site must have an active publishing entitlement, at least one enabled service, and intake explicitly enabled by its owner.

## Owner setup

1. Open the rental website's **Fleet Studio** from the dashboard.
2. Under **Fleet**, add the cars and, where relevant, drivers. Enter accurate fleet identifiers and rates.
3. Under **Settings**, enable only the services the operator is authorised and prepared to provide: self-drive and/or rentals with a driver.
4. Optionally enter a UPI ID for an account controlled by the rental operator. BringMyWeb validates only its format; it does not verify account ownership. The operator must independently confirm the receiving account before enabling customer QR payments.
5. Publish the website and confirm its publishing entitlement is active.
6. Enable booking intake only after the service details, fleet and operator arrangements are ready.
7. Use **Calendar** to block maintenance, offline reservations and unavailable periods.

## UPI display gate

UPI QR display is disabled unless the platform environment variable `NEXT_PUBLIC_RENTAL_UPI=true` is enabled. Keep it disabled until the platform operator has reviewed the customer payment flow and the relevant merchant arrangements. When disabled, the customer is instructed to contact the rental operator. A saved UPI ID alone does not enable QR payments.

The rental flow does not automatically collect, settle or refund payments. Operators manually verify incoming transfers and record refunds. Never mark a transfer as verified unless it has been checked in the receiving account.

## Release checks

- Confirm the operator controls the UPI ID and has completed any required merchant/account verification.
- Confirm prices, deposits, cancellation terms, pickup instructions, insurance, licence and vehicle eligibility requirements are accurate and approved by the operator.
- Test a full booking request, offer, customer acceptance, payment-reporting, operator verification, pickup, return, dispute and refund workflow in a disposable environment before accepting real bookings.
- Confirm that expired publishing entitlement pauses new booking intake.
- Keep the platform UPI flag disabled until the operator and platform owner explicitly approve activation.

This document describes the product controls; it does not replace legal review, merchant verification, insurance requirements or local transport compliance.
