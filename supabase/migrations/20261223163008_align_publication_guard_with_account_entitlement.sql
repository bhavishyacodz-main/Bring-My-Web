-- Honor the same owner-scoped active complimentary override as the publication RPC.
-- Preserve paused-template, ownership and active site-entitlement enforcement.
CREATE OR REPLACE FUNCTION public.enforce_site_publication_entitlement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner_id uuid;
  v_template_id text;
BEGIN
  SELECT s.user_id, s.template_id
    INTO v_owner_id, v_template_id
  FROM public.sites s
  WHERE s.id = NEW.site_id
  FOR UPDATE;

  IF NOT FOUND OR v_owner_id IS DISTINCT FROM NEW.created_by THEN
    RAISE EXCEPTION 'Website is unavailable' USING ERRCODE = 'P0002';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.site_template_registry registry
    WHERE registry.template_id = v_template_id
      AND registry.publication_status = 'published'
  ) THEN
    RAISE EXCEPTION 'TEMPLATE_NOT_AVAILABLE'
      USING ERRCODE = '42501',
            HINT = 'This template is paused and cannot be published.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.site_publish_entitlements e
    WHERE e.site_id = NEW.site_id
      AND e.owner_id = v_owner_id
      AND e.starts_at <= pg_catalog.now()
      AND e.expires_at > pg_catalog.now()
  ) AND NOT EXISTS (
    SELECT 1
    FROM public.site_publish_account_overrides o
    WHERE o.owner_id = v_owner_id
      AND o.starts_at <= pg_catalog.now()
      AND (o.expires_at IS NULL OR o.expires_at > pg_catalog.now())
  ) THEN
    RAISE EXCEPTION 'PUBLISH_ENTITLEMENT_REQUIRED'
      USING ERRCODE = 'P0001',
            HINT = 'Renew publishing access to make this website public again.';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_site_publication_entitlement()
  FROM PUBLIC, anon, authenticated, service_role;

-- Complimentary access retains the shortest active plan resource limits.
CREATE OR REPLACE FUNCTION public.site_effective_plan_limits(p_site_id uuid)
RETURNS TABLE(template_id text,products_or_services_limit integer,courses_limit integer,
  faculty_limit integer,vehicles_limit integer,drivers_limit integer,
  enquiries_per_30_days integer,enquiries_mode text,booking_requests_per_30_days integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$
  SELECT s.template_id,
    COALESCE(e.products_or_services_limit,p.products_or_services_limit),
    COALESCE(e.courses_limit,p.courses_limit),
    COALESCE(e.faculty_limit,p.faculty_limit),
    COALESCE(e.vehicles_limit,p.vehicles_limit),
    COALESCE(e.drivers_limit,p.drivers_limit),
    COALESCE(e.enquiries_per_30_days,p.enquiries_per_30_days),
    COALESCE(e.enquiries_mode,p.enquiries_mode),
    COALESCE(e.booking_requests_per_30_days,p.booking_requests_per_30_days)
  FROM public.sites s
  LEFT JOIN public.site_publish_entitlements e ON e.site_id=s.id AND e.owner_id=s.user_id
    AND e.starts_at<=pg_catalog.now() AND e.expires_at>pg_catalog.now()
  LEFT JOIN LATERAL (
    SELECT catalog.* FROM public.commercial_plan_catalog catalog
    WHERE catalog.template_id=s.template_id AND catalog.is_active
      AND (e.id IS NULL OR catalog.duration_days=7)
    ORDER BY catalog.duration_days ASC LIMIT 1
  ) p ON true
  WHERE s.id=p_site_id AND (
    e.id IS NOT NULL OR (p.template_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.site_publish_account_overrides o
      WHERE o.owner_id=s.user_id AND o.starts_at<=pg_catalog.now()
        AND (o.expires_at IS NULL OR o.expires_at>pg_catalog.now())
    ))
  )
  ORDER BY e.expires_at DESC NULLS LAST LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.site_effective_plan_limits(uuid) FROM PUBLIC,anon,authenticated,service_role;

