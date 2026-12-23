-- Allow Gym Membership Manager's published commercial plan snapshot during payment fulfilment.
-- The previous constraint covered BioStudio, SkillBridge and RentAnything only.
ALTER TABLE public.site_publish_entitlements
  DROP CONSTRAINT site_publish_entitlements_commercial_snapshot_check;

ALTER TABLE public.site_publish_entitlements
  ADD CONSTRAINT site_publish_entitlements_commercial_snapshot_check
  CHECK (
    (
      source = 'complimentary'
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
      AND enquiries_mode = ANY (ARRAY['limited', 'whatsapp-based'])
      AND support_tier = ANY (ARRAY['standard', 'priority'])
      AND (
        (
          plan_template_id = 'tpl_biostudio_v1'
          AND products_or_services_limit = 50
          AND enquiries_mode = 'whatsapp-based'
        )
        OR
        (
          plan_template_id = 'tpl_skillbridge_education_v1'
          AND courses_limit = 30
          AND faculty_limit = 20
          AND enquiries_per_30_days = 500
          AND enquiries_mode = 'limited'
        )
        OR
        (
          plan_template_id = 'tpl_rentanything_auto_v1'
          AND vehicles_limit = 30
          AND drivers_limit = 20
          AND enquiries_per_30_days = 1000
          AND booking_requests_per_30_days = 300
          AND enquiries_mode = 'limited'
        )
        OR
        (
          plan_template_id = 'tpl_gym_membership_manager_v1'
          AND products_or_services_limit = 50
          AND courses_limit IS NULL
          AND faculty_limit IS NULL
          AND vehicles_limit IS NULL
          AND drivers_limit IS NULL
          AND enquiries_per_30_days IS NULL
          AND enquiries_mode = 'whatsapp-based'
          AND booking_requests_per_30_days IS NULL
        )
      )
    )
  );

DO $verify$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.site_publish_entitlements'::regclass
      AND conname = 'site_publish_entitlements_commercial_snapshot_check'
      AND pg_get_constraintdef(oid) LIKE '%tpl_gym_membership_manager_v1%'
  ) THEN
    RAISE EXCEPTION 'Gym commercial entitlement snapshot constraint was not installed';
  END IF;
END;
$verify$;
