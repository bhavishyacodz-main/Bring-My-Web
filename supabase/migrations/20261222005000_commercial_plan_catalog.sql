-- Version 1.0 owner-configurable commercial plan catalogue.
-- The seeded values are the approved launch defaults. Checkout and the private
-- owner-management API will consume this table; no payment provider is enabled here.

CREATE TABLE public.commercial_plan_catalog (
  template_id text NOT NULL,
  duration_days integer NOT NULL,
  price_inr integer NOT NULL,
  storage_mb integer NOT NULL,
  traffic_gb_per_30_days integer NOT NULL,
  products_or_services_limit integer,
  courses_limit integer,
  faculty_limit integer,
  vehicles_limit integer,
  drivers_limit integer,
  enquiries_per_30_days integer,
  enquiries_mode text NOT NULL DEFAULT 'limited',
  booking_requests_per_30_days integer,
  support_tier text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  PRIMARY KEY (template_id, duration_days),
  CONSTRAINT commercial_plan_catalog_duration_check
    CHECK (duration_days IN (7, 30, 90, 180, 365)),
  CONSTRAINT commercial_plan_catalog_price_check
    CHECK (price_inr > 0),
  CONSTRAINT commercial_plan_catalog_storage_check
    CHECK (storage_mb > 0),
  CONSTRAINT commercial_plan_catalog_traffic_check
    CHECK (traffic_gb_per_30_days > 0),
  CONSTRAINT commercial_plan_catalog_enquiries_check
    CHECK (
      (enquiries_mode = 'limited' AND enquiries_per_30_days IS NOT NULL AND enquiries_per_30_days >= 0)
      OR (enquiries_mode = 'whatsapp-based' AND enquiries_per_30_days IS NULL)
    ),
  CONSTRAINT commercial_plan_catalog_support_check
    CHECK (support_tier IN ('standard', 'priority')),
  CONSTRAINT commercial_plan_catalog_template_check
    CHECK (template_id IN (
      'tpl_biostudio_v1',
      'tpl_skillbridge_education_v1',
      'tpl_rentanything_auto_v1'
    )),
  CONSTRAINT commercial_plan_catalog_nonnegative_limits_check
    CHECK (
      (products_or_services_limit IS NULL OR products_or_services_limit >= 0)
      AND (courses_limit IS NULL OR courses_limit >= 0)
      AND (faculty_limit IS NULL OR faculty_limit >= 0)
      AND (vehicles_limit IS NULL OR vehicles_limit >= 0)
      AND (drivers_limit IS NULL OR drivers_limit >= 0)
      AND (booking_requests_per_30_days IS NULL OR booking_requests_per_30_days >= 0)
    )
);

ALTER TABLE public.commercial_plan_catalog ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.commercial_plan_catalog FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.commercial_plan_catalog TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.commercial_plan_catalog TO service_role;

CREATE POLICY commercial_plan_catalog_public_active_read
  ON public.commercial_plan_catalog FOR SELECT TO anon, authenticated
  USING (is_active);

INSERT INTO public.commercial_plan_catalog (
  template_id, duration_days, price_inr, storage_mb, traffic_gb_per_30_days,
  products_or_services_limit, courses_limit, faculty_limit, vehicles_limit, drivers_limit,
  enquiries_per_30_days, enquiries_mode, booking_requests_per_30_days, support_tier
)
SELECT template_id, duration_days, price_inr, storage_mb, traffic_gb_per_30_days,
  products_or_services_limit, courses_limit, faculty_limit, vehicles_limit, drivers_limit,
  enquiries_per_30_days, enquiries_mode, booking_requests_per_30_days, support_tier
FROM (VALUES
  ('tpl_biostudio_v1', 7, 79, 100, 5, 50, NULL, NULL, NULL, NULL, NULL, 'whatsapp-based', NULL, 'standard'),
  ('tpl_biostudio_v1', 30, 199, 100, 5, 50, NULL, NULL, NULL, NULL, NULL, 'whatsapp-based', NULL, 'standard'),
  ('tpl_biostudio_v1', 90, 499, 100, 5, 50, NULL, NULL, NULL, NULL, NULL, 'whatsapp-based', NULL, 'standard'),
  ('tpl_biostudio_v1', 180, 899, 100, 5, 50, NULL, NULL, NULL, NULL, NULL, 'whatsapp-based', NULL, 'standard'),
  ('tpl_biostudio_v1', 365, 1499, 100, 5, 50, NULL, NULL, NULL, NULL, NULL, 'whatsapp-based', NULL, 'standard'),
  ('tpl_skillbridge_education_v1', 7, 129, 250, 10, NULL, 30, 20, NULL, NULL, 500, 'limited', NULL, 'standard'),
  ('tpl_skillbridge_education_v1', 30, 349, 250, 10, NULL, 30, 20, NULL, NULL, 500, 'limited', NULL, 'standard'),
  ('tpl_skillbridge_education_v1', 90, 899, 250, 10, NULL, 30, 20, NULL, NULL, 500, 'limited', NULL, 'standard'),
  ('tpl_skillbridge_education_v1', 180, 1599, 250, 10, NULL, 30, 20, NULL, NULL, 500, 'limited', NULL, 'standard'),
  ('tpl_skillbridge_education_v1', 365, 2799, 250, 10, NULL, 30, 20, NULL, NULL, 500, 'limited', NULL, 'standard'),
  ('tpl_rentanything_auto_v1', 7, 199, 500, 20, NULL, NULL, NULL, 30, 20, 1000, 'limited', 300, 'priority'),
  ('tpl_rentanything_auto_v1', 30, 599, 500, 20, NULL, NULL, NULL, 30, 20, 1000, 'limited', 300, 'priority'),
  ('tpl_rentanything_auto_v1', 90, 1499, 500, 20, NULL, NULL, NULL, 30, 20, 1000, 'limited', 300, 'priority'),
  ('tpl_rentanything_auto_v1', 180, 2699, 500, 20, NULL, NULL, NULL, 30, 20, 1000, 'limited', 300, 'priority'),
  ('tpl_rentanything_auto_v1', 365, 4999, 500, 20, NULL, NULL, NULL, 30, 20, 1000, 'limited', 300, 'priority')
) AS plans(
  template_id, duration_days, price_inr, storage_mb, traffic_gb_per_30_days,
  products_or_services_limit, courses_limit, faculty_limit, vehicles_limit, drivers_limit,
  enquiries_per_30_days, enquiries_mode, booking_requests_per_30_days, support_tier
)
ON CONFLICT (template_id, duration_days) DO NOTHING;

CREATE INDEX commercial_plan_catalog_active_lookup_idx
  ON public.commercial_plan_catalog (template_id, duration_days)
  WHERE is_active;
