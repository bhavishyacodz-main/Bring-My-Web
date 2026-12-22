-- Synchronize the rental package starter without changing immutable validation schemas or existing sites.
DO $$
BEGIN
  UPDATE public.site_template_registry
  SET default_document = $json${"site":{"title":"Your Rental Business","description":"Explore vehicle rental options and send a booking enquiry."},"sections":[{"id":"identity","type":"identity","enabled":true,"props":{"businessName":"Your Rental Business","city":"Your city","palette":"River"}},{"id":"hero","type":"hero","enabled":true,"props":{"headline":"Find the right ride for your journey.","subtitle":"Explore available vehicles and contact the rental team to discuss your trip.","layoutVariant":"panorama"}},{"id":"fleet","type":"fleet","enabled":true,"props":{"heading":"Explore the fleet","pickupPoint":"Add your pickup location","layoutVariant":"cards"}},{"id":"guide","type":"guide","enabled":true,"props":{"heading":"Before you book","instructions":"Add your booking requirements, pickup process and any documents customers need. Confirm that all details match your local rules and actual business process."}}],"registration":{"fields":[]},"metadata":{}}$json$::jsonb
  WHERE template_id = 'tpl_rentanything_auto_v1'
    AND template_version = '1.0.0' AND content_schema_version = 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rental starter registry row is missing';
  END IF;
END;
$$;
