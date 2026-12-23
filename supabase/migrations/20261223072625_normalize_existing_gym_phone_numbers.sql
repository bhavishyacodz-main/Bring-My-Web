-- Normalize existing Gym contact numbers to the same E.164-like form used by new writes.
UPDATE public.gym_members
SET whatsapp_number = CASE
  WHEN length(regexp_replace(whatsapp_number,'\D','','g'))=10 THEN '+91'||regexp_replace(whatsapp_number,'\D','','g')
  ELSE '+'||regexp_replace(whatsapp_number,'\D','','g')
END
WHERE whatsapp_number !~ '^\+[1-9][0-9]{7,14}$';
UPDATE public.gym_profiles
SET whatsapp_number = CASE
  WHEN length(regexp_replace(whatsapp_number,'\D','','g'))=10 THEN '+91'||regexp_replace(whatsapp_number,'\D','','g')
  ELSE '+'||regexp_replace(whatsapp_number,'\D','','g')
END
WHERE whatsapp_number !~ '^\+[1-9][0-9]{7,14}$';
