-- Publish a paid website in the same transaction that records its first successful capture.
-- If publication cannot complete, the fulfilment transaction rolls back and the provider
-- webhook/reconciliation worker can safely retry after the publication blocker is fixed.
CREATE OR REPLACE FUNCTION public.publish_paid_site_after_capture()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_publication record;
BEGIN
  SELECT *
  INTO v_publication
  FROM public.publish_paid_site_snapshot(NEW.site_id);

  IF v_publication.disposition IS DISTINCT FROM 'published'
     AND v_publication.disposition IS DISTINCT FROM 'already_published' THEN
    RAISE EXCEPTION 'Paid site publication did not complete'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.publish_paid_site_after_capture() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.publish_paid_site_after_capture() FROM anon;
REVOKE ALL ON FUNCTION public.publish_paid_site_after_capture() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.publish_paid_site_after_capture() TO service_role;

DROP TRIGGER IF EXISTS billing_orders_publish_paid_site ON public.billing_orders;
CREATE TRIGGER billing_orders_publish_paid_site
AFTER UPDATE OF status ON public.billing_orders
FOR EACH ROW
WHEN (OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 'paid')
EXECUTE FUNCTION public.publish_paid_site_after_capture();
