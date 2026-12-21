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
});
