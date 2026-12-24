-- Normalize national trunk prefixes before enforcing the unique E.164 phone key.
-- India uses a leading zero in some national dialing formats; it is not part of
-- the subscriber number when a country code is present.
CREATE OR REPLACE FUNCTION public.gym_normalize_member_phone_before_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
  v_digits text := pg_catalog.regexp_replace(COALESCE(NEW.whatsapp_number, ''), '[^0-9]', '', 'g');
BEGIN
  IF pg_catalog.length(v_digits) = 11 AND pg_catalog.left(v_digits, 1) = '0' THEN
    v_digits := '91' || pg_catalog.substr(v_digits, 2);
  ELSIF pg_catalog.length(v_digits) = 13 AND pg_catalog.left(v_digits, 3) = '910' THEN
    v_digits := '91' || pg_catalog.substr(v_digits, 4);
  ELSIF pg_catalog.length(v_digits) = 10 THEN
    v_digits := '91' || v_digits;
  END IF;

  IF v_digits !~ '^[1-9][0-9]{7,14}$' THEN
    RAISE EXCEPTION 'Enter a valid international WhatsApp number' USING ERRCODE = '22023';
  END IF;

  NEW.whatsapp_number := '+' || v_digits;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS gym_members_normalize_phone_before_write ON public.gym_members;
CREATE TRIGGER gym_members_normalize_phone_before_write
BEFORE INSERT OR UPDATE OF whatsapp_number ON public.gym_members
FOR EACH ROW
EXECUTE FUNCTION public.gym_normalize_member_phone_before_write();

REVOKE ALL ON FUNCTION public.gym_normalize_member_phone_before_write() FROM PUBLIC, anon, authenticated;
