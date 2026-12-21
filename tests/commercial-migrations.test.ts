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
