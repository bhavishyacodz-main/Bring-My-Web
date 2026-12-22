-- Approved test environments only. Creates two synthetic users and a rental fixture in a subtransaction.
-- The success exception rolls back all mutations. Any failed assertion also aborts the fixture.

DO $verify$
DECLARE
  owner_uuid uuid:=gen_random_uuid(); other_uuid uuid:=gen_random_uuid(); site_uuid uuid; car_uuid uuid; trip_uuid uuid;
  guest text:=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
  stranger text:=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
  d jsonb; v jsonb; denied boolean;
BEGIN
 BEGIN
  INSERT INTO auth.users(id) VALUES(owner_uuid),(other_uuid);
  UPDATE public.site_template_registry SET publication_status='published' WHERE template_id='tpl_rentanything_auto_v1';
  PERFORM set_config('request.jwt.claim.sub',owner_uuid::text,true);
  SET LOCAL ROLE authenticated;
  SELECT id INTO STRICT site_uuid FROM public.create_site_draft('Rental verification','rental-check-'||replace(owner_uuid::text,'-',''),'tpl_rentanything_auto_v1','1.0.0',1);
  PERFORM public.publish_site_snapshot(site_uuid,0,null);
  RESET ROLE;
  INSERT INTO rental.access(site,valid_until,self_drive,chauffeur,accepting) VALUES(site_uuid,now()+interval '1 day',true,true,true);
  SET LOCAL ROLE authenticated;
  PERFORM public.rental_command(site_uuid,'save','{"kind":"Car","label":"Synthetic Car","unit":"CHECK","daily":2499,"deposit":5000,"km":250,"perKm":8,"self":true,"driver":true}',null);
  v:=public.rental_command(site_uuid,'desk','{}',null);
  car_uuid:=(v#>>'{resources,0,id}')::uuid;
  IF car_uuid IS NULL OR v->>'live'<>'true' THEN RAISE EXCEPTION 'Owner desk did not load'; END IF;
  denied:=false;
  PERFORM set_config('request.jwt.claim.sub',other_uuid::text,true);
  BEGIN PERFORM public.rental_command(site_uuid,'desk','{}',null); EXCEPTION WHEN raise_exception THEN IF SQLERRM='Rental desk unavailable.' THEN denied:=true; ELSE RAISE; END IF; END;
  IF NOT denied THEN RAISE EXCEPTION 'Non-owner desk was accessible'; END IF;
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub','',true);
  SET LOCAL ROLE anon;
  d:=jsonb_build_object('pickup',now()+interval '12 hours','dropoff',now()+interval '83 hours 59 minutes','service','Self-drive');
  v:=public.rental_command(site_uuid,'search',d,guest);
  IF jsonb_array_length(v)<>1 OR (v#>>'{0,fare}')::int<>749700 OR v#>>'{0,unit}' IS NOT NULL THEN RAISE EXCEPTION 'Guest search/quote failed'; END IF;
  PERFORM public.rental_command(site_uuid,'request',d||jsonb_build_object('name','Synthetic check','phone','9000000001','consent','yes','car',car_uuid),guest);
  v:=public.rental_command(site_uuid,'status','{}',guest);
  trip_uuid:=(v->>'id')::uuid;
  IF trip_uuid IS NULL OR v->>'phone' IS NOT NULL OR v->>'secret' IS NOT NULL OR (v->>'deposit')::int<>500000 THEN RAISE EXCEPTION 'Guest status failed'; END IF;
  denied:=false;
  BEGIN PERFORM public.rental_command(site_uuid,'status','{}',stranger); EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE '%unavailable%' THEN denied:=true; ELSE RAISE; END IF; END;
  IF NOT denied THEN RAISE EXCEPTION 'Wrong guest token accepted'; END IF;
  denied:=false;
  BEGIN PERFORM count(*) FROM rental.trips; EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Private table readable'; END IF;
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub',owner_uuid::text,true);
  SET LOCAL ROLE authenticated;
  PERFORM public.rental_command(site_uuid,'offer',jsonb_build_object('id',trip_uuid,'terms','Synthetic only'),null);
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub','',true);
  SET LOCAL ROLE anon;
  PERFORM public.rental_command(site_uuid,'accept','{}',guest);
  v:=public.rental_command(site_uuid,'status','{}',guest);
  IF v->>'payee' IS NOT NULL THEN RAISE EXCEPTION 'Unconfigured payee leaked'; END IF;
  RESET ROLE;
  RAISE EXCEPTION USING ERRCODE='Z0001',MESSAGE='verified; rollback synthetic fixture';
 EXCEPTION WHEN SQLSTATE 'Z0001' THEN
   RAISE NOTICE 'PASS real database roles, site creation and publication, guest privacy, price, hold and acceptance; synthetic changes rolled back';
 END;
END $verify$;
SELECT 'PASS synthetic booking and authorization transaction rolled back' as result,
 (select publication_status from public.site_template_registry where template_id='tpl_rentanything_auto_v1') as rental_status,
 (select count(*) from rental.trips) as trips,
 (select count(*) from rental.access) as access,
 (select n.nspname from pg_extension e join pg_namespace n on n.oid=e.extnamespace where e.extname='btree_gist') as extension_schema;
