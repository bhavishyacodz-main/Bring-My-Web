-- Make paid-site publication part of the payment fulfilment transaction.
-- A captured payment is not committed as fulfilled unless its immutable public
-- snapshot is committed in the same database transaction.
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
