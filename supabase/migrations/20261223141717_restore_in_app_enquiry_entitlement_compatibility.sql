-- Keep the commercial entitlement snapshot compatible with the existing
-- in-app enquiry mode while retaining the new trial source contract.
--
-- This migration is intentionally idempotent: production received the same
-- correction during the 2026-12-23 migration rollout, and this file aligns
-- the repository migration history with that applied change.

ALTER TABLE public.site_publish_entitlements
  DROP CONSTRAINT IF EXISTS site_publish_entitlements_commercial_snapshot_check;

ALTER TABLE public.site_publish_entitlements
  ADD CONSTRAINT site_publish_entitlements_commercial_snapshot_check CHECK (
    (
      source IN ('complimentary', 'trial')
      AND plan_template_id IS NULL
      AND plan_duration_days IS NULL
      AND price_paid_inr IS NULL
      AND storage_limit_mb IS NULL
      AND traffic_gb_per_30_days IS NULL
      AND products_or_services_limit IS NULL
      AND courses_limit IS NULL
      AND faculty_limit IS NULL
      AND vehicles_limit IS NULL
      AND drivers_limit IS NULL
      AND enquiries_per_30_days IS NULL
      AND enquiries_mode IS NULL
      AND booking_requests_per_30_days IS NULL
      AND support_tier IS NULL
    )
    OR
    (
      source = 'payment'
      AND plan_template_id IS NOT NULL
      AND plan_duration_days = ANY (ARRAY[7, 30, 90, 180, 365])
      AND price_paid_inr > 0
      AND storage_limit_mb > 0
      AND traffic_gb_per_30_days > 0
      AND (products_or_services_limit IS NULL OR products_or_services_limit > 0)
      AND (courses_limit IS NULL OR courses_limit > 0)
      AND (faculty_limit IS NULL OR faculty_limit > 0)
      AND (vehicles_limit IS NULL OR vehicles_limit > 0)
      AND (drivers_limit IS NULL OR drivers_limit > 0)
      AND (
        (enquiries_mode = 'limited' AND enquiries_per_30_days IS NOT NULL AND enquiries_per_30_days > 0)
        OR (enquiries_mode = ANY (ARRAY['whatsapp-based', 'in-app']) AND enquiries_per_30_days IS NULL)
      )
      AND (booking_requests_per_30_days IS NULL OR booking_requests_per_30_days > 0)
      AND support_tier = ANY (ARRAY['standard', 'priority'])
    )
  );
