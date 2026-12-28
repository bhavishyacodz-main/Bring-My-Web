import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const billing = readFileSync(resolve(process.cwd(), "supabase/migrations/20261222010000_billing_orders_and_offers.sql"), "utf8");
const versions = readFileSync(resolve(process.cwd(), "supabase/migrations/20261222012000_commercial_plan_versions_and_owner_audit.sql"), "utf8");

describe("commercial migration source contracts", () => {
  it("contains a complete Razorpay order reference guard before fulfilment", () => {
    expect(billing).toContain("p_razorpay_order_id !~ '^order_[A-Za-z0-9]{8,40}$' THEN");
    expect(billing).not.toContain("p_razorpay_order_id !~ '^order_[A-Za-z0-9]{8,40}\n");
  });

  it("creates immutable price snapshots and records owner price changes", () => {
    expect(versions).toContain("CREATE TABLE public.commercial_plan_versions");
    expect(versions).toContain("CREATE TABLE public.owner_audit_logs");
    expect(versions).toContain("public.owner_update_commercial_plan_price");
    expect(versions).toContain("'commercial_plan.price_updated'");
    expect(versions).toContain("REVOKE ALL ON FUNCTION public.owner_update_commercial_plan_price");
  });
});

const launchOffers = readFileSync(resolve(process.cwd(), "supabase/migrations/20261222013000_exact_launch_price_offers.sql"), "utf8");

describe("exact launch-price offer contracts", () => {
  it("snapshots fixed offer prices separately from percentage discounts", () => {
    expect(launchOffers).toContain("ADD COLUMN fixed_price_inr integer");
    expect(launchOffers).toContain("ADD COLUMN offer_price_inr");
    expect(launchOffers).toContain("amount_due_inr = offer_price_inr");
  });

  it("uses the exact first-purchase launch prices for 30-day plans", () => {
    expect(launchOffers).toContain("WHEN 'tpl_biostudio_v1' THEN 99");
    expect(launchOffers).toContain("WHEN 'tpl_skillbridge_education_v1' THEN 199");
    expect(launchOffers).toContain("WHEN 'tpl_rentanything_auto_v1' THEN 399");
    expect(launchOffers).toContain("p_duration_days=30");
  });

  it("serializes account eligibility and reserves offers transactionally", () => {
    expect(launchOffers).toContain("billing-first-offer:");
    expect(launchOffers).toContain("reserved_count=reserved_count+1");
    expect(launchOffers).toContain("redeemed_count+o.reserved_count<o.max_redemptions");
    expect(launchOffers).toContain("grant_customer_fixed_price_offer");
  });
  it("keeps fixed-price offers limited to valid 30-day plan prices", () => {
    expect(launchOffers).toContain("o.fixed_price_inr IS NULL OR p_duration_days=30");
    expect(launchOffers).toContain("p.duration_days=30 AND p.is_active");
    expect(launchOffers).toContain("p_fixed_price_inr>=v_plan_price");
  });
});

const rental = readFileSync(resolve(process.cwd(), "supabase/migrations/20261221230000_rental_operations.sql"), "utf8");
const trial = readFileSync(resolve(process.cwd(), "supabase/migrations/20261222004000_account_trial_and_commercial_policy.sql"), "utf8");

describe("first-launch rental expiry and complimentary access contracts", () => {
  it("blocks new public rental requests when publishing entitlement or acceptance is inactive", () => {
    expect(rental).toContain("ready:=live and a.accepting");
    expect(rental).toContain("if not ready or not (case when self then a.self_drive else a.chauffeur end) then raise exception 'This service is currently paused.'");
  });

  it("keeps owner desk visibility and confirmed-trip return actions independent of public intake", () => {
    expect(rental).toContain("if op='desk' and staff then");
    expect(rental).toContain("elsif op='pickup' and staff and b.stage='Confirmed'");
    expect(rental).toContain("elsif op='return' and staff and b.stage='Driving'");
    expect(rental).not.toContain("elsif op='return' and staff and ready");
  });

  it("allows only one owner-approved 24-hour complimentary trial per account", () => {
    expect(trial).toContain("grant_customer_complimentary_trial");
    expect(trial).toContain("pg_catalog.now() + interval '24 hours'");
    expect(trial).toContain("site_publish_entitlements_one_complimentary_per_account");
    expect(trial).toContain("TO service_role");
  });
});

const refundAudit = readFileSync(resolve(process.cwd(), "supabase/migrations/20261222014000_first_launch_refund_audit.sql"), "utf8");

describe("first-launch refund audit contracts", () => {
  it("records owner review and completion in the same database transaction", () => {
    expect(refundAudit).toContain("billing_refund.'||p_decision");
    expect(refundAudit).toContain("'billing_refund.completed'");
    expect(refundAudit).toContain("INSERT INTO public.owner_audit_logs");
    expect(refundAudit).toContain("p_actor_id uuid");
    expect(refundAudit).toContain("TO service_role");
  });

  it("keeps refund completion idempotent and tied to the approved full amount", () => {
    expect(refundAudit).toContain("v_request.status='completed'");
    expect(refundAudit).toContain("v_request.amount_inr*100::bigint IS DISTINCT FROM p_amount_paise");
    expect(refundAudit).toContain("SET status='refunded'");
  });
});

const atomicTrial = readFileSync(resolve(process.cwd(), "supabase/migrations/20261222015000_atomic_complimentary_trial_audit.sql"), "utf8");

describe("atomic complimentary trial audit migration", () => {
  it("writes the owner audit in the same transaction as the one-per-account grant", () => {
    expect(atomicTrial).toContain("owner_grant_customer_complimentary_trial");
    expect(atomicTrial).toContain("public.grant_customer_complimentary_trial(p_owner_id,p_site_id)");
    expect(atomicTrial).toContain("INSERT INTO public.owner_audit_logs");
    expect(atomicTrial).toContain("'customer_trial.granted'");
    expect(atomicTrial).toContain("TO service_role");
  });
});

const rentalLaunch = readFileSync(resolve(process.cwd(), "supabase/migrations/20261222016000_rentanything_launch_activation.sql"), "utf8");

describe("RentAnything Version 1.0 activation contracts", () => {
  it("publishes the exact registered launch schema version", () => {
    expect(rentalLaunch).toContain("template_id='tpl_rentanything_auto_v1'");
    expect(rentalLaunch).toContain("template_version='1.0.0'");
    expect(rentalLaunch).toContain("content_schema_version=1");
    expect(rentalLaunch).toContain("SET publication_status='published'");
  });

  it("synchronizes rental operations expiry with every publishing entitlement", () => {
    expect(rentalLaunch).toContain("site_publish_entitlements_sync_rental_access");
    expect(rentalLaunch).toContain("AFTER INSERT ON public.site_publish_entitlements");
    expect(rentalLaunch).toContain("GREATEST(current_access.valid_until,EXCLUDED.valid_until)");
  });

  it("preserves owner control of new rental intake", () => {
    expect(rentalLaunch).not.toContain("SET accepting=true");
    expect(rentalLaunch).not.toContain("self_drive=true");
    expect(rentalLaunch).not.toContain("chauffeur=true");
  });
});

const rentalRefundSync = readFileSync(resolve(process.cwd(), "supabase/migrations/20261222017000_rentanything_refund_expiry_sync.sql"), "utf8");

describe("RentAnything refund and entitlement expiry synchronization", () => {
  it("recalculates operational access after entitlement insertion, expiry update, or deletion", () => {
    expect(rentalRefundSync).toContain("AFTER INSERT OR UPDATE OF expires_at OR DELETE");
    expect(rentalRefundSync).toContain("pg_catalog.max(e.expires_at)");
    expect(rentalRefundSync).toContain("COALESCE(v_expires_at,pg_catalog.now())");
    expect(rentalRefundSync).toContain("SET valid_until=EXCLUDED.valid_until");
  });

  it("does not leave a longer stale rental access expiry after a refund", () => {
    expect(rentalRefundSync).not.toContain("GREATEST(current_access.valid_until,EXCLUDED.valid_until)");
    expect(rentalRefundSync).toContain("UPDATE rental.access AS current_access");
    expect(rentalRefundSync).toContain("DROP TRIGGER IF EXISTS site_publish_entitlements_sync_rental_access");
  });
});

const atomicOffer = readFileSync(resolve(process.cwd(), "supabase/migrations/20261222018000_atomic_owner_offer_audit.sql"), "utf8");

describe("atomic owner offer audit migration", () => {
  it("creates fixed-price or percentage offers and their audit record in one transaction", () => {
    expect(atomicOffer).toContain("owner_grant_customer_plan_offer");
    expect(atomicOffer).toContain("public.grant_customer_fixed_price_offer");
    expect(atomicOffer).toContain("public.grant_customer_plan_offer");
    expect(atomicOffer).toContain("INSERT INTO public.owner_audit_logs");
    expect(atomicOffer).toContain("'customer_offer.granted'");
    expect(atomicOffer).toContain("TO service_role");
  });
});

const billingRecovery = readFileSync(resolve(process.cwd(), "supabase/migrations/20261222019000_billing_reconciliation_and_checkout_leases.sql"), "utf8");
const attachedOrderRecovery = readFileSync(resolve(process.cwd(), "supabase/migrations/20261222020000_preserve_provider_attached_orders.sql"), "utf8");

describe("billing checkout and payment recovery contracts", () => {
  it("leases provider-order creation and never fails an already attached provider order", () => {
    expect(billingRecovery).toContain("claim_billing_order_checkout");
    expect(billingRecovery).toContain("checkout_claimed_until=pg_catalog.now()+interval '30 seconds'");
    expect(billingRecovery).toContain("AND razorpay_order_id IS NULL");
    expect(billingRecovery).toContain("GRANT EXECUTE ON FUNCTION public.fail_billing_order(uuid,text) TO service_role");
    expect(billingRecovery).not.toContain("GRANT EXECUTE ON FUNCTION public.fail_billing_order(uuid,text) TO authenticated");
  });

  it("recovers provider-verified late captures and serializes entitlement extension per website", () => {
    expect(billingRecovery).toContain("v_order.status NOT IN('pending','failed','cancelled')");
    expect(billingRecovery).toContain("site-publishing-renewal:");
    expect(billingRecovery).toContain("pg_catalog.max(e.expires_at)");
    expect(billingRecovery).toContain("GRANT EXECUTE ON FUNCTION public.complete_billing_order(text,text,bigint,text) TO service_role");
  });

  it("does not expire a provider-attached order based only on the local checkout timer", () => {
    expect(attachedOrderRecovery).toContain("AND b.razorpay_order_id IS NULL");
    expect(attachedOrderRecovery).toContain("OR b.razorpay_order_id IS NOT NULL");
  });
});

const providerExpiry = readFileSync(resolve(process.cwd(), "supabase/migrations/20261222021000_reconcile_expired_unpaid_provider_orders.sql"), "utf8");
const retireUnsupportedExpiry = readFileSync(resolve(process.cwd(), "supabase/migrations/20261222153603_retire_unsupported_provider_expiry_rpc.sql"), "utf8");
const checkoutRouteSource = readFileSync(resolve(process.cwd(), "src/app/api/billing/orders/route.ts"), "utf8");

describe("unsupported provider expiry retirement", () => {
  it("revokes the legacy expiry RPC because Razorpay exposes no expired order status", () => {
    expect(retireUnsupportedExpiry).toContain("REVOKE ALL ON FUNCTION public.expire_unpaid_billing_order(uuid,text,boolean)");
    expect(retireUnsupportedExpiry).toContain("FROM PUBLIC,anon,authenticated,service_role");
  });

  it("reconciles only documented provider order states in the active checkout route", () => {
    expect(checkoutRouteSource).not.toContain("expire_unpaid_billing_order");
    expect(checkoutRouteSource).toContain("historicalOrder.status===\"created\"");
    expect(checkoutRouteSource).toContain("historicalOrder.status===\"attempted\"");
    expect(checkoutRouteSource).toContain("historicalOrder.status===\"paid\"");
  });
});


describe("provider-confirmed expiry reconciliation", () => {
  it("releases an attached order only after provider expiry and no-capture confirmation", () => {
    expect(providerExpiry).toContain("p_provider_order_status IS DISTINCT FROM 'expired'");
    expect(providerExpiry).toContain("p_no_captured_payment IS DISTINCT FROM true");
    expect(providerExpiry).toContain("AND razorpay_order_id IS NOT NULL AND expires_at<=pg_catalog.now()");
    expect(providerExpiry).toContain("GRANT EXECUTE ON FUNCTION public.expire_unpaid_billing_order(uuid,text,boolean)");
  });
});


const pausedTemplateGates = readFileSync(resolve(process.cwd(), "supabase/migrations/20261222082704_enforce_paused_template_commercial_gates.sql"), "utf8");

describe("paused-template commercial launch gates", () => {
  it("deactivates existing RentAnything plans without deleting their catalogue records", () => {
    expect(pausedTemplateGates).toContain("UPDATE public.commercial_plan_catalog");
    expect(pausedTemplateGates).toContain("SET is_active = false");
    expect(pausedTemplateGates).toContain("WHERE template_id = 'tpl_rentanything_auto_v1'");
    expect(pausedTemplateGates).not.toMatch(/DELETE\\s+FROM\\s+public\\.commercial_plan_catalog/i);
  });

  it("prevents plan reactivation while the authoritative template registry is unpublished", () => {
    expect(pausedTemplateGates).toContain("enforce_commercial_plan_template_publication");
    expect(pausedTemplateGates).toContain("registry.publication_status = 'published'");
    expect(pausedTemplateGates).toContain("commercial_plan_catalog_require_published_template");
    expect(pausedTemplateGates).toContain("TEMPLATE_NOT_AVAILABLE");
  });

  it("blocks publication and rollback for paused templates while preserving entitlement checks", () => {
    expect(pausedTemplateGates).toContain("CREATE OR REPLACE FUNCTION public.enforce_site_publication_entitlement()");
    expect(pausedTemplateGates).toContain("v_owner_id IS DISTINCT FROM NEW.created_by");
    expect(pausedTemplateGates).toContain("registry.publication_status = 'published'");
    expect(pausedTemplateGates).toContain("PUBLISH_ENTITLEMENT_REQUIRED");
  });
});


const pausedCheckout = readFileSync(resolve(process.cwd(), "supabase/migrations/20261222082709_block_checkout_for_unpublished_templates.sql"), "utf8");

describe("unpublished-template checkout enforcement", () => {
  it("checks site ownership and template publication before idempotent or pending-order reuse", () => {
    const guard = pausedCheckout.indexOf("registry.publication_status='published'");
    const idempotency = pausedCheckout.indexOf("WHERE b.owner_id=v_owner_id AND b.request_key=p_request_key");
    expect(guard).toBeGreaterThan(-1);
    expect(idempotency).toBeGreaterThan(guard);
    expect(pausedCheckout).toContain("TEMPLATE_NOT_AVAILABLE");
    expect(pausedCheckout).toContain("WHERE s.id=p_site_id AND s.user_id=v_owner_id");
  });

  it("preserves service-role webhook reconciliation permissions", () => {
    expect(pausedCheckout).toContain("GRANT EXECUTE ON FUNCTION public.create_billing_order(uuid,integer,uuid) TO authenticated");
    expect(pausedCheckout).not.toContain("REVOKE ALL ON FUNCTION public.complete_billing_order");
  });
});


const billingReconciliation = readFileSync(resolve(process.cwd(), "supabase/migrations/20261222151554_billing_reconciliation_contract_and_provider_refunds.sql"), "utf8");

describe("billing reconciliation contract and provider refund recovery", () => {
  it("allows safe provider-confirmed retry without requiring local checkout expiry", () => {
    const rotation = billingReconciliation.slice(
      billingReconciliation.indexOf("CREATE OR REPLACE FUNCTION public.replace_failed_razorpay_billing_order"),
      billingReconciliation.indexOf("$function$;", billingReconciliation.indexOf("CREATE OR REPLACE FUNCTION public.replace_failed_razorpay_billing_order")),
    );
    expect(rotation).toContain("p_provider_order_status NOT IN ('created','attempted')");
    expect(rotation).toContain("p_all_attempts_failed IS DISTINCT FROM true");
    expect(rotation).toContain("AND b.razorpay_order_id=p_expected_razorpay_order_id");
    expect(rotation).not.toContain("expires_at<=pg_catalog.now()");
  });

  it("provides a service-only commercial schema contract check", () => {
    expect(billingReconciliation).toContain("CREATE OR REPLACE FUNCTION public.billing_commercial_schema_status()");
    expect(billingReconciliation).toContain("to_regprocedure('public.complete_billing_order(text,text,bigint,text)')");
    expect(billingReconciliation).toContain("to_regprocedure('public.complete_billing_refund(uuid,text,bigint,uuid)')");
    expect(billingReconciliation).toContain("REVOKE ALL ON FUNCTION public.billing_commercial_schema_status() FROM PUBLIC,anon,authenticated");
    expect(billingReconciliation).toContain("GRANT EXECUTE ON FUNCTION public.billing_commercial_schema_status() TO service_role");
  });

  it("records provider refunds privately and idempotently", () => {
    expect(billingReconciliation).toContain("CREATE TABLE IF NOT EXISTS public.billing_provider_refund_events");
    expect(billingReconciliation).toContain("ALTER TABLE public.billing_provider_refund_events ENABLE ROW LEVEL SECURITY");
    expect(billingReconciliation).toContain("REVOKE ALL ON public.billing_provider_refund_events FROM PUBLIC,anon,authenticated,service_role");
    expect(billingReconciliation).toContain("CREATE OR REPLACE FUNCTION public.record_provider_refund_event");
    expect(billingReconciliation).toContain("RETURN v_existing.disposition");
    expect(billingReconciliation).toContain("v_disposition:='reconciled'");
    expect(billingReconciliation).toContain("GRANT EXECUTE ON FUNCTION public.record_provider_refund_event(text,text,bigint,text)");
  });

  it("rebuilds later paid entitlement dates when an earlier purchase is refunded", () => {
    expect(billingReconciliation).toContain("CREATE OR REPLACE FUNCTION public.rebuild_site_publish_entitlement_schedule_after_refund()");
    expect(billingReconciliation).toContain("CREATE TRIGGER billing_orders_rebuild_entitlements_after_refund");
    expect(billingReconciliation).toContain("b.status='paid'");
    expect(billingReconciliation).toContain("SET starts_at=v_cursor,expires_at=v_cursor+v_duration");
  });
});

const billingContractReadiness = readFileSync(resolve(process.cwd(), "supabase/migrations/20261222151910_billing_contract_readiness_and_refund_index.sql"), "utf8");

describe("billing readiness and refund event index", () => {
  it("checks the exact customer refund RPC signature and durable provider event table", () => {
    expect(billingContractReadiness).toContain("to_regprocedure('public.request_billing_refund(uuid,text,text)')");
    expect(billingContractReadiness).toContain("to_regprocedure('public.record_provider_refund_event(text,text,bigint,text)')");
    expect(billingContractReadiness).toContain("public.billing_provider_refund_events");
  });

  it("indexes provider refund order references for foreign-key operations", () => {
    expect(billingContractReadiness).toContain("billing_provider_refund_events_order_idx");
    expect(billingContractReadiness).toContain("ON public.billing_provider_refund_events(billing_order_id)");
  });
});

const billingSafeRetry = readFileSync(resolve(process.cwd(), "supabase/migrations/20261222152036_reuse_razorpay_order_for_safe_retry.sql"), "utf8");
const billingExternalRefundReview = readFileSync(resolve(process.cwd(), "supabase/migrations/20261222152219_track_external_refund_review_status.sql"), "utf8");

describe("safe provider retry and external refund review migrations", () => {
  it("reuses a provider order rather than detaching it after a final failed attempt", () => {
    expect(billingSafeRetry).toContain("CREATE OR REPLACE FUNCTION public.extend_billing_checkout_expiry");
    expect(billingSafeRetry).toContain("SET expires_at=pg_catalog.now()+interval '20 minutes'");
    expect(billingSafeRetry).not.toContain("SET razorpay_order_id=NULL");
    expect(billingSafeRetry).toContain("REVOKE ALL ON FUNCTION public.replace_failed_razorpay_billing_order(uuid,text,text,integer,boolean)");
    expect(billingSafeRetry).toContain("FROM PUBLIC,anon,authenticated,service_role");
  });

  it("records externally processed full refunds while requiring owner review", () => {
    expect(billingExternalRefundReview).toContain("p_approved_in_app boolean");
    expect(billingExternalRefundReview).toContain("Provider confirmed a full refund outside the in-app approval workflow; owner review is required.");
    expect(billingExternalRefundReview).toContain("THEN 'reconciled' ELSE 'manual_review_required'");
    expect(billingExternalRefundReview).toContain("SET status='completed'");
    expect(billingExternalRefundReview).toContain("to_regprocedure('public.record_provider_refund_event(text,text,bigint,text,boolean)')");
  });
});

const refundBeforeCapture = readFileSync(resolve(process.cwd(), "supabase/migrations/20261222153255_reconcile_refund_before_capture.sql"), "utf8");

describe("refund webhook before capture reconciliation", () => {
  it("maps provider refunds to a durable attempt before payment ID attachment", () => {
    expect(refundBeforeCapture).toContain("record_provider_refund_event(text,text,text,bigint,text,boolean)");
    expect(refundBeforeCapture).toContain("WHERE a.razorpay_order_id=p_razorpay_order_id");
    expect(refundBeforeCapture).toContain("razorpay_payment_id=p_payment_id");
    expect(refundBeforeCapture).toContain("SET status='refunded'");
    expect(refundBeforeCapture).toContain("'provider-refund:'");
  });

  it("keeps both refund reconciliation signatures service-role-only", () => {
    expect(refundBeforeCapture).toContain("REVOKE ALL ON FUNCTION public.record_provider_refund_event(text,text,text,bigint,text,boolean) FROM PUBLIC,anon,authenticated");
    expect(refundBeforeCapture).toContain("GRANT EXECUTE ON FUNCTION public.record_provider_refund_event(text,text,text,bigint,text,boolean) TO service_role");
    expect(refundBeforeCapture).toContain("has_function_privilege('anon','public.record_provider_refund_event(text,text,text,bigint,text,boolean)','EXECUTE') IS FALSE");
  });
});

const billingVerifyRoute = readFileSync(resolve(process.cwd(), "src/app/api/billing/orders/[orderId]/verify/route.ts"), "utf8");
const billingWorkspace = readFileSync(resolve(process.cwd(), "src/features/billing/billing-workspace.tsx"), "utf8");

describe("refunded checkout status handling", () => {
  it("returns an explicit refunded state before any further provider checkout attempt", () => {
    expect(billingVerifyRoute).toContain('if (order.status === "refunded")');
    expect(billingVerifyRoute).toContain('status: "refunded"');
    expect(billingVerifyRoute).toContain("Publishing access was not granted");
  });

  it("clears the pending checkout and stops polling when the provider confirms a refund", () => {
    const refundBranch = billingWorkspace.slice(billingWorkspace.indexOf('if (result?.status === "refunded"'), billingWorkspace.indexOf('if (reason !== "submitted"'));
    expect(refundBranch).toContain("setPendingCheckout(null)");
    expect(refundBranch).toContain("setPaymentVerifying(false)");
    expect(refundBranch).toContain("return;");
    expect(billingWorkspace).toContain('verification.result.status === "refunded"');
    expect(refundBranch).toContain("Payment refunded.");
  });
});


const gymEnquiryContract = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20261223090537_align_gym_commercial_enquiry_constraints.sql"),
  "utf8",
);

describe("Gym in-app enquiry commercial lifecycle compatibility", () => {
  it("allows in-app enquiries in both billing orders and paid entitlement snapshots", () => {
    expect(gymEnquiryContract).toContain("DROP CONSTRAINT billing_orders_plan_snapshot_check");
    expect(gymEnquiryContract).toContain("enquiries_mode IN ('whatsapp-based', 'in-app')");
    expect(gymEnquiryContract).toContain("DROP CONSTRAINT site_publish_entitlements_commercial_snapshot_check");
    expect(gymEnquiryContract).toContain("commercial_plan_catalog_enquiries_check");
  });

  it("keeps limited enquiries paired with a positive cap and non-limited modes unmetered", () => {
    expect(gymEnquiryContract).toContain("enquiries_mode = 'limited'");
    expect(gymEnquiryContract).toContain("enquiries_per_30_days IS NOT NULL");
    expect(gymEnquiryContract).toContain("enquiries_per_30_days > 0");
    expect(gymEnquiryContract).toContain("enquiries_per_30_days IS NULL");
  });

  it("makes the commercial readiness gate verify all three enquiry-mode constraints", () => {
    expect(gymEnquiryContract.match(/pg_catalog\.pg_get_constraintdef\(oid\) LIKE '%in-app%'/g)).toHaveLength(5);
    expect(gymEnquiryContract).toContain("Commercial lifecycle readiness failed after enquiry-mode alignment");
  });
});

const pausedPublicReads = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20261223153236_gate_public_reads_for_paused_templates.sql"),
  "utf8",
);

describe("paused-template public read enforcement", () => {
  it("requires an exact published template version and schema before exposing a site", () => {
    expect(pausedPublicReads).toContain("CREATE OR REPLACE FUNCTION public.is_site_template_publicly_available(p_site_id uuid)");
    expect(pausedPublicReads).toContain("registry.template_id = s.template_id");
    expect(pausedPublicReads).toContain("registry.template_version = s.template_version");
    expect(pausedPublicReads).toContain("registry.content_schema_version = s.content_schema_version");
    expect(pausedPublicReads).toContain("registry.publication_status = 'published'");
    expect(pausedPublicReads).toContain("REVOKE ALL ON FUNCTION public.is_site_template_publicly_available(uuid)");
  });

  it("blocks paused templates from public snapshots, media, and Gym public catalogue reads", () => {
    expect(pausedPublicReads).toContain("AND public.is_site_template_publicly_available(s.id)");
    expect(pausedPublicReads).toContain("AND public.is_site_template_publicly_available(site.id)");
    expect(pausedPublicReads).toContain("CREATE OR REPLACE FUNCTION public.get_public_site_snapshot");
    expect(pausedPublicReads).toContain("CREATE OR REPLACE FUNCTION public.is_public_site_asset");
    expect(pausedPublicReads).toContain("CREATE OR REPLACE FUNCTION public.gym_get_public_membership_plans");
    expect(pausedPublicReads).toContain("CREATE OR REPLACE FUNCTION public.gym_get_public_profile");
    expect(pausedPublicReads).toContain("CREATE OR REPLACE FUNCTION public.get_public_site_sitemap");
    expect(pausedPublicReads).toContain("AND public.is_site_template_publicly_available(s.id)");
  });

  it("preserves publication entitlement, deletion, checksum, and rental asset safeguards", () => {
    expect(pausedPublicReads).toContain("public.is_site_publication_entitled(s.id)");
    expect(pausedPublicReads).toContain("public.is_site_deletion_pending(s.id)");
    expect(pausedPublicReads).toContain("p.snapshot_checksum = pg_catalog.md5(p.snapshot::text)");
    expect(pausedPublicReads).toContain("JOIN rental.access access");
    expect(pausedPublicReads).toContain("a.deletion_token IS NULL");
  });
});

const pausedPublicReadPostgres = readFileSync(
  resolve(process.cwd(), "scripts/test-paused-template-public-reads-postgres.mjs"),
  "utf8",
);

const pausedPublicWrites = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20261223153258_gate_public_writes_for_paused_templates.sql"),
  "utf8",
);

describe("paused-template public write enforcement", () => {
  it("requires exact published template availability before Gym registration", () => {
    expect(pausedPublicWrites).toContain("CREATE OR REPLACE FUNCTION public.gym_public_register_member");
    expect(pausedPublicWrites).toContain("AND public.is_site_template_publicly_available(s.id)");
    expect(pausedPublicWrites).toContain("Gym registration is unavailable");
  });

  it("requires exact published template availability before accepting public enquiries", () => {
    expect(pausedPublicWrites).toContain("CREATE OR REPLACE FUNCTION public.submit_public_site_enquiry");
    expect(pausedPublicWrites).toContain("AND public.is_site_template_publicly_available(s.id)");
    expect(pausedPublicWrites).toContain("IF NOT FOUND OR v_template_id NOT IN");
  });

  it("preserves the original consent, validation, rate-limit and duplicate protections", () => {
    expect(pausedPublicWrites).toContain("p_whatsapp_consent IS NULL");
    expect(pausedPublicWrites).toContain("v_attempts > 5");
    expect(pausedPublicWrites).toContain("ON CONFLICT (site_id, whatsapp_number) DO NOTHING");
    expect(pausedPublicWrites).toContain("p_consent IS DISTINCT FROM true");
    expect(pausedPublicWrites).toContain("Enquiry rate limit reached");
  });
});


describe("paused-template Storage policy regression coverage", () => {
  it("exercises the private helper used by the live Storage SELECT policy", () => {
    expect(pausedPublicReadPostgres).toContain("CREATE FUNCTION private.is_public_site_media_object");
    expect(pausedPublicReadPostgres).toContain("public.is_public_site_asset(a.site_id,a.id)");
    expect(pausedPublicReadPostgres).toContain("paused Storage object is blocked through the live policy helper");
    expect(pausedPublicReadPostgres).toContain("paused templates must be omitted from the public sitemap");
  });
});

const restoreSixDraftCap = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20261223154151_restore_free_account_draft_cap_six.sql"),
  "utf8",
);
const freeDraftCapPostgres = readFileSync(
  resolve(process.cwd(), "scripts/test-free-account-draft-cap-postgres.mjs"),
  "utf8",
);

describe("six-draft free-account policy restoration", () => {
  it("restores the six-draft cap after the previously applied removal migration", () => {
    expect(restoreSixDraftCap).toContain("v_draft_count >= 6");
    expect(restoreSixDraftCap).toContain("FREE_DRAFT_LIMIT_REACHED");
    expect(restoreSixDraftCap).toContain("A free account can keep up to six draft websites.");
    expect(restoreSixDraftCap).toContain("pg_advisory_xact_lock");
    expect(restoreSixDraftCap).toContain("e.source = 'payment'");
  });

  it("covers the sixth-draft boundary, idempotent retries, and paid-account exemption", () => {
    expect(freeDraftCapPostgres).toContain("await db.exec(removeFreeDraftCapMigration)");
    expect(freeDraftCapPostgres).toContain("await db.exec(restoreSixDraftCapMigration)");
    expect(freeDraftCapPostgres).toContain("the seventh free draft must be rejected");
    expect(freeDraftCapPostgres).toContain("paid accounts remain exempt from the six-draft free cap");
    expect(freeDraftCapPostgres).toContain("authenticated users must not bypass the capped idempotent RPC");
  });
});
