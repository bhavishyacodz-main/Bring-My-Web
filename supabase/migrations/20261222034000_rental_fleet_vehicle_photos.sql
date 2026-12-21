-- Optional private vehicle photos attached to real Fleet Studio records.
-- Existing resources remain valid with NULL photo references.
ALTER TABLE rental.resources
  ADD COLUMN photo_asset_id uuid,
  ADD COLUMN photo_alt text NOT NULL DEFAULT '',
  ADD COLUMN category text NOT NULL DEFAULT 'Other',
  ADD COLUMN seats smallint NOT NULL DEFAULT 5,
  ADD COLUMN transmission text NOT NULL DEFAULT 'Not specified',
  ADD COLUMN fuel_type text NOT NULL DEFAULT 'Not specified';

ALTER TABLE rental.resources
  ADD CONSTRAINT rental_resources_photo_alt_length_check
    CHECK (pg_catalog.char_length(photo_alt) <= 500),
  ADD CONSTRAINT rental_resources_category_check
    CHECK (category IN ('Hatchback', 'Sedan', 'SUV', 'MPV', 'Luxury', 'Other')),
  ADD CONSTRAINT rental_resources_seats_check CHECK (seats BETWEEN 1 AND 20),
  ADD CONSTRAINT rental_resources_transmission_check
    CHECK (transmission IN ('Manual', 'Automatic', 'Not specified')),
  ADD CONSTRAINT rental_resources_fuel_type_check
    CHECK (fuel_type IN ('Petrol', 'Diesel', 'CNG', 'Electric', 'Hybrid', 'Not specified')),
  ADD CONSTRAINT rental_resources_photo_asset_fk
    FOREIGN KEY (site, photo_asset_id)
    REFERENCES public.site_assets(site_id, id)
    ON DELETE RESTRICT;

CREATE INDEX rental_resources_photo_asset_idx
  ON rental.resources(site, photo_asset_id)
  WHERE photo_asset_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.set_rental_resource_photo(
  p_site_id uuid,
  p_resource_id uuid,
  p_asset_id uuid,
  p_alt_text text DEFAULT ''
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_owner_id uuid;
  v_alt_text text := pg_catalog.btrim(coalesce(p_alt_text, ''));
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_site_id IS NULL OR p_resource_id IS NULL OR pg_catalog.char_length(v_alt_text) > 500 THEN
    RAISE EXCEPTION 'Invalid vehicle photo details' USING ERRCODE = '22023';
  END IF;

  SELECT s.user_id INTO v_owner_id
  FROM public.sites s
  WHERE s.id = p_site_id AND s.template_id = 'tpl_rentanything_auto_v1'
  FOR UPDATE;
  IF v_owner_id IS DISTINCT FROM v_user_id THEN
    RAISE EXCEPTION 'Rental website unavailable' USING ERRCODE = '42501';
  END IF;
  IF public.is_site_deletion_pending(p_site_id) THEN
    RAISE EXCEPTION 'Website deletion is pending' USING ERRCODE = '55000';
  END IF;
  PERFORM 1 FROM rental.resources r
  WHERE r.site = p_site_id AND r.id = p_resource_id AND r.kind = 'Car'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Vehicle unavailable' USING ERRCODE = 'P0002';
  END IF;

  IF p_asset_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.site_assets a
    JOIN storage.objects o ON o.bucket_id = a.bucket_id AND o.name = a.object_path
    WHERE a.site_id = p_site_id AND a.id = p_asset_id
      AND a.owner_id = v_user_id AND a.bucket_id = 'site-media'
      AND a.deletion_token IS NULL
  ) THEN
    RAISE EXCEPTION 'Vehicle photo must belong to this website and be available' USING ERRCODE = '22023';
  END IF;

  UPDATE rental.resources
  SET photo_asset_id = p_asset_id,
      photo_alt = CASE WHEN p_asset_id IS NULL THEN '' ELSE v_alt_text END
  WHERE site = p_site_id AND id = p_resource_id;
  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.set_rental_resource_photo(uuid, uuid, uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_rental_resource_photo(uuid, uuid, uuid, text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.set_rental_resource_specs(
  p_site_id uuid,
  p_resource_id uuid,
  p_category text,
  p_seats smallint,
  p_transmission text,
  p_fuel_type text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $spec$
DECLARE
  v_user_id uuid := auth.uid();
  v_owner_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_category IS NULL OR p_seats IS NULL OR p_transmission IS NULL OR p_fuel_type IS NULL
     OR p_category NOT IN ('Hatchback', 'Sedan', 'SUV', 'MPV', 'Luxury', 'Other')
     OR p_seats NOT BETWEEN 1 AND 20
     OR p_transmission NOT IN ('Manual', 'Automatic', 'Not specified')
     OR p_fuel_type NOT IN ('Petrol', 'Diesel', 'CNG', 'Electric', 'Hybrid', 'Not specified') THEN
    RAISE EXCEPTION 'Vehicle specifications are invalid' USING ERRCODE = '22023';
  END IF;
  SELECT s.user_id INTO v_owner_id
  FROM public.sites s
  WHERE s.id = p_site_id AND s.template_id = 'tpl_rentanything_auto_v1'
  FOR UPDATE;
  IF v_owner_id IS DISTINCT FROM v_user_id THEN
    RAISE EXCEPTION 'Rental website unavailable' USING ERRCODE = '42501';
  END IF;
  IF public.is_site_deletion_pending(p_site_id) THEN
    RAISE EXCEPTION 'Website deletion is pending' USING ERRCODE = '55000';
  END IF;
  UPDATE rental.resources
  SET category = p_category, seats = p_seats,
      transmission = p_transmission, fuel_type = p_fuel_type
  WHERE site = p_site_id AND id = p_resource_id AND kind = 'Car';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Vehicle unavailable' USING ERRCODE = 'P0002';
  END IF;
  RETURN true;
END;
$spec$;

REVOKE ALL ON FUNCTION public.set_rental_resource_specs(uuid, uuid, text, smallint, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_rental_resource_specs(uuid, uuid, text, smallint, text, text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.get_rental_resource_photos(p_site_id uuid)
RETURNS TABLE (resource_id uuid, asset_id uuid, alt_text text, category text, seats smallint, transmission text, fuel_type text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT r.id, r.photo_asset_id, coalesce(nullif(r.photo_alt, ''), a.alt_text, ''), r.category, r.seats, r.transmission, r.fuel_type
  FROM rental.resources r
  LEFT JOIN public.site_assets a ON a.site_id = r.site AND a.id = r.photo_asset_id AND a.bucket_id = 'site-media' AND a.deletion_token IS NULL
  JOIN public.sites owner_site ON owner_site.id = r.site
  JOIN rental.access access ON access.site = r.site AND access.valid_until > pg_catalog.now()
  WHERE r.site = p_site_id
    AND r.kind = 'Car'
    AND r.active
    AND (r.photo_asset_id IS NULL OR (a.id IS NOT NULL AND a.owner_id = owner_site.user_id))
    AND EXISTS (SELECT 1 FROM public.get_public_site_snapshot(p_site_id));
$$;

REVOKE ALL ON FUNCTION public.get_rental_resource_photos(uuid)
  FROM PUBLIC, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_rental_resource_photos(uuid)
  TO anon, authenticated;

-- Published vehicle photos are public only while attached to an active car
-- belonging to the currently published RentAnything site.
CREATE OR REPLACE FUNCTION public.is_public_site_asset(p_site_id uuid, p_asset_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.sites s
    JOIN public.site_publications p
      ON p.site_id = s.id AND p.publication_version = s.published_version
    JOIN public.site_assets a
      ON a.site_id = s.id AND a.id = p_asset_id
      AND a.owner_id = s.user_id AND a.bucket_id = 'site-media'
    WHERE s.id = p_site_id
      AND s.published_version IS NOT NULL
      AND p.asset_ids @> ARRAY[p_asset_id]::uuid[]
      AND p.snapshot_checksum = pg_catalog.md5(p.snapshot::text)
  ) OR EXISTS (
    SELECT 1
    FROM public.sites s
    JOIN public.site_publications p
      ON p.site_id = s.id AND p.publication_version = s.published_version
    JOIN rental.access access
      ON access.site = s.id AND access.valid_until > pg_catalog.now()
    JOIN rental.resources r
      ON r.site = s.id AND r.photo_asset_id = p_asset_id
      AND r.kind = 'Car' AND r.active
    JOIN public.site_assets a
      ON a.site_id = s.id AND a.id = r.photo_asset_id
      AND a.owner_id = s.user_id AND a.bucket_id = 'site-media'
      AND a.deletion_token IS NULL
    WHERE s.id = p_site_id
      AND s.published_version IS NOT NULL
      AND p.snapshot_checksum = pg_catalog.md5(p.snapshot::text)
  );
$$;

REVOKE ALL ON FUNCTION public.is_public_site_asset(uuid, uuid)
  FROM PUBLIC, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_public_site_asset(uuid, uuid)
  TO anon, authenticated;

-- Stop media cleanup before it removes bytes for an asset still attached to
-- an operator's fleet record. The site row lock in both operations serializes
-- this check with photo assignment.
CREATE OR REPLACE FUNCTION public.prevent_deleting_rental_vehicle_photo()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.deletion_token IS NOT NULL
     AND OLD.deletion_token IS DISTINCT FROM NEW.deletion_token
     AND EXISTS (
       SELECT 1 FROM rental.resources r
       WHERE r.site = OLD.site_id AND r.photo_asset_id = OLD.id
     ) THEN
    RAISE EXCEPTION 'Asset is retained by a rental vehicle'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_deleting_rental_vehicle_photo()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER site_assets_retain_rental_vehicle_photos
  BEFORE UPDATE OF deletion_token ON public.site_assets
  FOR EACH ROW EXECUTE FUNCTION public.prevent_deleting_rental_vehicle_photo();
