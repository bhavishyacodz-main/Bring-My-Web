-- Dormant package. Approval and service entitlements are independent of site edits.
insert into public.site_template_schema_registry(template_id,template_version,content_schema_version,validation_schema)
values ('tpl_rentanything_auto_v1','1.0.0',1,'{"registration":{"maxFields":0},"packageId":"tpl_rentanything_auto_v1","packageVersion":"1.0.0","documentSchemaVersion":1,"sections":[{"type":"identity","required":true,"singleton":true,"propsSchema":{"type":"object","additionalProperties":false,"required":["businessName","city","palette"],"properties":{"businessName":{"type":"string","minLength":1,"maxLength":52},"city":{"type":"string","minLength":1,"maxLength":52},"palette":{"type":"string","enum":["River","Sunset","Orchid"]}}}},{"type":"hero","required":false,"singleton":true,"propsSchema":{"type":"object","additionalProperties":false,"required":["headline","subtitle","layoutVariant"],"properties":{"headline":{"type":"string","minLength":1,"maxLength":72},"subtitle":{"type":"string","minLength":1,"maxLength":160},"layoutVariant":{"type":"string","enum":["panorama","compact"]}}}},{"type":"fleet","required":true,"singleton":true,"propsSchema":{"type":"object","additionalProperties":false,"required":["heading","pickupPoint","layoutVariant"],"properties":{"heading":{"type":"string","minLength":1,"maxLength":52},"pickupPoint":{"type":"string","minLength":1,"maxLength":52},"layoutVariant":{"type":"string","enum":["cards","list"]}}}},{"type":"guide","required":false,"singleton":true,"propsSchema":{"type":"object","additionalProperties":false,"required":["heading","instructions"],"properties":{"heading":{"type":"string","minLength":1,"maxLength":52},"instructions":{"type":"string","minLength":1,"maxLength":350}}}}]}');
insert into public.site_template_registry(template_id,template_version,content_schema_version,publication_status,default_document)
values ('tpl_rentanything_auto_v1','1.0.0',1,'unpublished','{"site":{"title":"Narmada Drive","description":"Car rentals in Jabalpur"},"sections":[{"id":"identity","type":"identity","enabled":true,"props":{"businessName":"Narmada Drive","city":"Jabalpur","palette":"River"}},{"id":"hero","type":"hero","enabled":true,"props":{"headline":"Take the scenic route.","subtitle":"Choose your own wheels or ride with a local driver.","layoutVariant":"panorama"}},{"id":"fleet","type":"fleet","enabled":true,"props":{"heading":"Choose your car","pickupPoint":"Civic Centre","layoutVariant":"cards"}},{"id":"guide","type":"guide","enabled":true,"props":{"heading":"Before you go","instructions":"Bring your valid driving licence for self-drive. Meet us at the pickup desk 15 minutes early."}}],"registration":{"fields":[]},"metadata":{}}');

create extension if not exists btree_gist;
create schema rental;
revoke all on schema rental from public, anon, authenticated;
grant usage on schema rental to anon, authenticated;

-- Only a trusted administrator can provision service modes, expiry and a verified merchant.
create table rental.access (
 site uuid primary key references public.sites(id) on delete restrict,
 valid_until timestamptz not null default '-infinity',
 self_drive boolean not null default false,
 chauffeur boolean not null default false,
 accepting boolean not null default false,
 payee text check (payee ~ '^[a-zA-Z0-9._-]{2,100}@[a-zA-Z0-9.-]{2,64}$')
);
create table rental.resources (
 site uuid not null references rental.access, id uuid default gen_random_uuid(),
 kind text not null check(kind in ('Car','Driver')),
 label text not null check(length(label) between 2 and 80),
 unit text not null check(length(unit) between 1 and 40),
 active boolean not null default true,
 self_drive boolean not null, chauffeur boolean not null,
 daily int not null, deposit int not null, km int not null, per_km int not null,
 primary key(site,id), unique(site,kind,unit)
);
create table rental.trips (
 site uuid not null references rental.access, id uuid default gen_random_uuid(),
 secret bytea not null, created timestamptz not null default now(),
 name text not null check(length(name) between 2 and 80),
 phone text not null check(phone ~ '^[6-9][0-9]{9}$'),
 car uuid not null, driver uuid, model text not null,
 service text not null check(service in ('Self-drive','Local','Airport','Outstation','Wedding')),
 destination text not null check(length(destination)<=180),
 pickup timestamptz not null, dropoff timestamptz not null,
 stage text not null check(stage in ('Requested','Offered','Accepted','Review','Confirmed','Driving','Returned','Closed','Expired','Cancelled')),
 deadline timestamptz, fare bigint not null, deposit bigint not null, km int not null, per_km int not null,
 hours int not null default 0, per_hour int not null default 0,
 terms text check(length(terms)<=500), claimed text, paid bigint not null default 0,
 extra bigint not null default 0, refund bigint not null default 0,
 start_km int, end_km int, started timestamptz, finished timestamptz,
 incident text check(length(incident)<=400), disputed boolean not null default false,
 primary key(site,id), unique(site,secret),
 foreign key(site,car) references rental.resources,
 foreign key(site,driver) references rental.resources
);
create index trips_site_date on rental.trips(site,created desc);
create index trips_deadline on rental.trips(site,deadline) where deadline is not null;
create table rental.calendar (
 site uuid not null, id uuid default gen_random_uuid(), resource uuid not null,
 trip uuid, reason text check(length(reason) between 2 and 100), span tstzrange not null,
 primary key(site,id), foreign key(site,resource) references rental.resources,
 foreign key(site,trip) references rental.trips,
 exclude using gist(site with =, resource with =, span with &&)
);
create index calendar_trip on rental.calendar(site,trip);
-- Independent, immutable records of manually checked receipts and refunds. Amounts in paise.
create table rental.ledger (
 site uuid not null, trip uuid not null, reference text not null check(reference ~ '^[A-Z0-9-]{6,40}$'),
 amount bigint not null check(amount<>0), checked_by uuid not null, recorded timestamptz not null default now(),
 primary key(site,reference), foreign key(site,trip) references rental.trips
);
create index ledger_trip on rental.ledger(site,trip);
create table rental.history (
 site uuid not null, trip uuid not null, at timestamptz not null default now(), actor uuid,
 action text not null, detail jsonb not null default '{}', foreign key(site,trip) references rental.trips
);
create index history_trip on rental.history(site,trip,at);
alter table rental.access enable row level security;
alter table rental.resources enable row level security;
alter table rental.trips enable row level security;
alter table rental.calendar enable row level security;
alter table rental.ledger enable row level security;
alter table rental.history enable row level security;
revoke all on all tables in schema rental from public, anon, authenticated;

create function rental.number(input text, low int, high int) returns int
language plpgsql immutable set search_path='' as $$
begin
 if coalesce(input,'') !~ '^[0-9]{1,9}$' or input::int not between low and high then
  raise exception 'Check the numeric fields.'; end if;
 return input::int;
end $$;
revoke all on function rental.number(text,int,int) from public;

create function rental.command(s uuid, op text, d jsonb, token text) returns jsonb
language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare
 owner_id uuid; member uuid:=auth.uid(); staff boolean:=token is null;
 a rental.access; r rental.resources; b rental.trips; stamp timestamptz;
 live boolean; ready boolean; secret_hash bytea; note jsonb:='{}';
 t1 timestamptz; t2 timestamptz; period tstzrange; days int; self boolean;
 ref text:=upper(trim(d->>'reference')); amount bigint; due bigint; h int;
begin
 if d is null or jsonb_typeof(d)<>'object' or octet_length(d::text)>4096 or op is null then raise exception 'Invalid request.'; end if;
 select user_id into owner_id from public.sites where id=s and template_id='tpl_rentanything_auto_v1';
 if not found or (staff and (member is null or member<>owner_id)) then raise exception 'Rental desk unavailable.'; end if;
 if not staff then
  if length(token)<>64 or token !~ '^[a-f0-9]{64}$' or op not in ('search','request','status','accept','report','cancel','dispute') then
   raise exception 'Invalid trip access.'; end if;
  secret_hash:=sha256(decode(token,'hex'));
 elsif op='desk' then
  insert into rental.access(site) values(s) on conflict do nothing;
 end if;
 -- Serialise all state changes per tenant. The exclusion constraint protects independent inserts too.
 select * into a from rental.access where site=s for update;
 if not found then raise exception 'Rental desk unavailable.'; end if;
 stamp:=clock_timestamp();
 live:=a.valid_until>stamp and exists(select 1 from public.get_public_site_snapshot(s))
    and exists(select 1 from public.site_template_registry where template_id='tpl_rentanything_auto_v1' and publication_status='published');
 ready:=live and a.accepting;
 with expired as (
  update rental.trips set stage='Expired', deadline=null where site=s and deadline<=stamp returning id
 )
 delete from rental.calendar where site=s and trip in (select id from expired);
 if op='desk' and staff then
  return jsonb_build_object('live',live,'accepting',a.accepting,'self',a.self_drive,'driver',a.chauffeur,
   'merchant',a.payee,'until',a.valid_until,
   'resources',coalesce((select jsonb_agg(to_jsonb(x) order by x.kind,x.label,x.unit) from rental.resources x where site=s),'[]'),
   'calendar',coalesce((select jsonb_agg(jsonb_build_object('id',id,'resource',resource,'trip',trip,'reason',reason,'start',lower(span),'end',upper(span)) order by lower(span))
     from rental.calendar where site=s and upper(span)>stamp),'[]'),
   'trips',coalesce((select jsonb_agg((to_jsonb(x)-'secret') || jsonb_build_object(
    'ledger',(select jsonb_agg(to_jsonb(l) order by recorded) from rental.ledger l where l.site=s and l.trip=x.id),
    'history',(select jsonb_agg(jsonb_build_object('at',at,'action',action,'detail',detail) order by at) from rental.history where site=s and trip=x.id))
    order by created desc) from rental.trips x where site=s and (stage not in ('Closed','Cancelled','Expired') or disputed or claimed is not null or created>stamp-interval '90 days')),'[]'));
 elsif op='intake' then
  update rental.access set accepting=(d->>'enabled')::boolean where site=s;
  return '{}';
 elsif op='save' then
  r.kind:=d->>'kind'; r.label:=trim(d->>'label'); r.unit:=upper(trim(d->>'unit'));
  r.self_drive:=r.kind='Car' and coalesce((d->>'self')::boolean,false);
  r.chauffeur:=r.kind='Driver' or coalesce((d->>'driver')::boolean,false);
  if not (r.self_drive or r.chauffeur) then raise exception 'Choose at least one service.'; end if;
  r.daily:=case when r.self_drive then rental.number(d->>'daily',1,1000000)*100 else 0 end;
  r.deposit:=case when r.self_drive then rental.number(d->>'deposit',0,1000000)*100 else 0 end;
  r.km:=case when r.self_drive then rental.number(d->>'km',0,10000) else 0 end;
  r.per_km:=case when r.self_drive then rental.number(d->>'perKm',0,10000)*100 else 0 end;
  insert into rental.resources(site,id,kind,label,unit,self_drive,chauffeur,daily,deposit,km,per_km)
  values(s,coalesce((d->>'id')::uuid,gen_random_uuid()),r.kind,r.label,r.unit,r.self_drive,r.chauffeur,r.daily,r.deposit,r.km,r.per_km)
  on conflict(site,id) do update set label=r.label,self_drive=r.self_drive,chauffeur=r.chauffeur,
   daily=r.daily,deposit=r.deposit,km=r.km,per_km=r.per_km
   where resources.kind=r.kind and resources.unit=r.unit;
  if not found then raise exception 'Check the resource ID.'; end if;
  return '{}';
 elsif op='toggle' then
  update rental.resources set active=(d->>'enabled')::boolean where site=s and id=(d->>'id')::uuid;
  if not found then raise exception 'Resource unavailable.'; end if;
  return '{}';
 elsif op='unblock' then
  delete from rental.calendar where site=s and id=(d->>'id')::uuid and trip is null;
  if not found then raise exception 'Block unavailable.'; end if;
  return '{}';
 end if;
 if op in ('search','request','block') then
  if op='request' and not staff and exists(select 1 from rental.trips where site=s and secret=secret_hash) then return '{}'; end if;
  t1:=(d->>'pickup')::timestamptz; t2:=(d->>'dropoff')::timestamptz;
  if t1 is null or t2 is null or t2<=t1 or t2>stamp+interval '400 days' or t2<=stamp then raise exception 'Check your dates.'; end if;
  if op='block' then
   insert into rental.calendar(site,resource,span,reason) values(s,(d->>'resource')::uuid,tstzrange(t1,t2),coalesce(trim(d->>'reason'),''));
   return '{}';
  end if;
  self:=d->>'service'='Self-drive';
  if not ready or not (case when self then a.self_drive else a.chauffeur end) then raise exception 'This service is currently paused.'; end if;
  if t1<stamp or t2-t1>interval '31 days' then raise exception 'Choose future dates up to 31 days apart.'; end if;
  days:=ceil(extract(epoch from t2-t1)/86400);
  period:=tstzrange(t1,t2+interval '1 hour');
  if not self and not exists(select 1 from rental.resources x where site=s and active and kind='Driver'
    and not exists(select 1 from rental.calendar c where c.site=s and resource=x.id and span && period))
  then if op='search' then return '[]'; end if; raise exception 'No driver available.'; end if;
  if op='search' then
   return coalesce((select jsonb_agg(jsonb_build_object('id',id,'label',label,
    'fare',case when self then daily::bigint*days else 0 end,
    'deposit',case when self then deposit else 0 end,'km',km*days,'per_km',per_km) order by label,id)
    from rental.resources x where site=s and active and kind='Car' and (case when self then self_drive else chauffeur end)
    and not exists(select 1 from rental.calendar c where c.site=s and resource=x.id and span && period)),'[]');
  end if;
  if staff or coalesce(d->>'consent','')<>'yes' then raise exception 'Please agree to share contact details.'; end if;
  select * into r from rental.resources where site=s and id=(d->>'car')::uuid and active and kind='Car'
   and (case when self then self_drive else chauffeur end);
  if not found or exists(select 1 from rental.calendar where site=s and resource=r.id and span && period) then raise exception 'Please search again.'; end if;
  if not self and length(coalesce(trim(d->>'destination'),''))<2 then raise exception 'Enter the destination.'; end if;
  if (select count(*) from rental.trips where site=s and created>stamp-interval '1 hour')>=100
    or (select count(*) from rental.trips where site=s and phone=d->>'phone' and created>stamp-interval '1 hour')>=4
    then raise exception 'Request limit reached. Please try later.'; end if;
  insert into rental.trips(site,secret,name,phone,car,model,service,destination,pickup,dropoff,stage,deadline,fare,deposit,km,per_km)
   values(s,secret_hash,trim(d->>'name'),d->>'phone',r.id,r.label,d->>'service',coalesce(trim(d->>'destination'),''),t1,t2,'Requested',t1,
    case when self then r.daily::bigint*days else 0 end,case when self then r.deposit else 0 end,
    case when self then r.km*days else 0 end,case when self then r.per_km else 0 end);
  return '{}';
 end if;
 select * into b from rental.trips where site=s and
  (case when staff then id=(d->>'id')::uuid else secret=secret_hash end);
 if not found or (not staff and b.dropoff<stamp-interval '90 days') then raise exception 'Trip unavailable.'; end if;
 self:=b.service='Self-drive';
 due:=b.fare+b.deposit;
 if op='status' and not staff then
  return (to_jsonb(b)-array['secret','name','phone','driver','car','site','incident','claimed']) ||
   jsonb_build_object('payee',case when ready and (case when self then a.self_drive else a.chauffeur end) and b.stage='Accepted' and b.deadline>stamp then a.payee end,
    'reported',b.claimed is not null);
 elsif op='offer' and staff and b.stage='Requested' then
  if not ready or not (case when self then a.self_drive else a.chauffeur end)
    or not exists(select 1 from rental.resources where site=s and id=b.car and active and (case when self then self_drive else chauffeur end))
    then raise exception 'Service unavailable.'; end if;
  b.terms:=trim(d->>'terms');
  if coalesce(length(b.terms),0)<3 then raise exception 'Include pickup and cancellation terms.'; end if;
  period:=tstzrange(b.pickup,b.dropoff+interval '1 hour');
  insert into rental.calendar(site,resource,trip,span) values(s,b.car,b.id,period);
  if not self then
   b.driver:=(d->>'driver')::uuid;
   if not exists(select 1 from rental.resources where site=s and id=b.driver and kind='Driver' and active)
    then raise exception 'Choose an active driver.'; end if;
   insert into rental.calendar(site,resource,trip,span) values(s,b.driver,b.id,period);
   b.fare:=rental.number(d->>'fare',1,1000000)*100;
   b.hours:=rental.number(d->>'hours',1,744);
   b.km:=rental.number(d->>'km',0,10000);
   b.per_km:=rental.number(d->>'perKm',0,10000)*100;
   b.per_hour:=rental.number(d->>'perHour',0,10000)*100;
  end if;
  b.stage:='Offered'; b.deadline:=least(stamp+interval '30 minutes',b.pickup);
 elsif op='accept' and not staff and b.stage='Offered' and ready
   and (case when self then a.self_drive else a.chauffeur end) then
  b.stage:='Accepted';
 elsif op='report' and not staff and b.stage='Accepted' then
  if coalesce(ref,'') !~ '^[A-Z0-9-]{6,40}$' then raise exception 'Check the transaction reference.'; end if;
  b.claimed:=ref; b.stage:='Review'; b.deadline:=least(stamp+interval '2 hours',b.pickup);
 elsif op='reject' and staff and b.stage='Review' then
  note:=jsonb_build_object('rejected',b.claimed);
  b.claimed:=null; b.stage:='Accepted'; b.deadline:=least(stamp+interval '15 minutes',b.pickup);
 elsif op='verify' and staff and b.stage in ('Accepted','Review','Expired','Cancelled') and b.paid=0 and b.fare>0 and b.terms is not null then
  if d->>'checked' is distinct from 'yes' or (b.claimed is not null and ref is distinct from b.claimed) then
   raise exception 'Match the reference against the actual credit.'; end if;
  amount:=rental.number(d->>'amount',1,999999999)::bigint*100;
  if amount<>due then raise exception 'Receipt must match the full quoted amount.'; end if;
  insert into rental.ledger(site,trip,reference,amount,checked_by) values(s,b.id,ref,amount,member);
  b.paid:=amount; b.deadline:=null; b.claimed:=null;
  if b.stage in ('Expired','Cancelled') then b.stage:='Returned'; b.refund:=amount;
  else b.stage:='Confirmed'; end if;
 elsif op='cancel' and b.stage in ('Requested','Offered','Accepted','Review','Confirmed') then
  b.deadline:=null;
  b.stage:=case when b.paid>0 then 'Returned' else 'Cancelled' end; b.refund:=b.paid;
  delete from rental.calendar where site=s and trip=b.id;
 elsif op='pickup' and staff and b.stage='Confirmed' and stamp>=b.pickup and stamp<b.dropoff then
  if d->>'checked' is distinct from 'yes' or length(coalesce(trim(d->>'condition'),'')) not between 3 and 300
    then raise exception 'Complete the handover checks.'; end if;
  if exists(select 1 from rental.trips x where x.site=s and (x.stage='Driving' or x.finished>stamp-interval '1 hour')
    and (x.car=b.car or x.driver=b.driver))
    or exists(select 1 from rental.resources where site=s and id in (b.car,b.driver) and not active)
    then raise exception 'Car or driver has not been released.'; end if;
  b.start_km:=rental.number(d->>'reading',0,9999999); b.stage:='Driving'; b.started:=stamp;
  note:=jsonb_build_object('reading',b.start_km,'condition',d->>'condition','checked',true);
 elsif op='return' and staff and b.stage='Driving' then
  b.end_km:=rental.number(d->>'reading',b.start_km,9999999);
  if length(coalesce(trim(d->>'condition'),'')) not between 3 and 300 then raise exception 'Record the return condition.'; end if;
  b.finished:=stamp;
  h:=case when self then 0 else greatest(0,ceil(extract(epoch from stamp-b.started)/3600)::int-b.hours) end;
  b.extra:=greatest(0,b.end_km-b.start_km-b.km)::bigint*b.per_km+h::bigint*b.per_hour+
    rental.number(d->>'charges',0,1000000)*100;
  b.refund:=greatest(0,b.deposit-b.extra); b.stage:='Returned';
  note:=jsonb_build_object('reading',b.end_km,'condition',d->>'condition','charges',d->>'charges','extraHours',h);
  update rental.calendar set span=tstzrange(lower(span),least(upper(span),stamp+interval '1 hour')) where site=s and trip=b.id;
 elsif op='dispute' and b.stage in ('Confirmed','Driving','Returned','Closed') and not b.disputed then
  b.disputed:=true; b.incident:=trim(d->>'reason');
  if coalesce(length(b.incident),0)<3 then raise exception 'Describe the issue.'; end if;
  note:=jsonb_build_object('issue',b.incident);
 elsif op='resolve' and staff and b.disputed then
  if length(coalesce(trim(d->>'reason'),'')) not between 3 and 400 then raise exception 'Record the resolution.'; end if;
  b.disputed:=false; note:=jsonb_build_object('resolution',d->>'reason');
 elsif op='settle' and staff and b.stage='Returned' and not b.disputed then
  amount:=case when b.refund>0 then -b.refund else b.extra-b.deposit end;
  if amount<>0 then
   if d->>'checked' is distinct from 'yes' or rental.number(d->>'amount',1,999999999)::bigint*100<>abs(amount)
    then raise exception 'Confirm the exact payment or refund.'; end if;
   insert into rental.ledger(site,trip,reference,amount,checked_by) values(s,b.id,ref,amount,member);
  end if;
  b.stage:='Closed';
 else raise exception 'Action unavailable. Refresh and check the trip time and status.'; end if;
 update rental.trips set driver=b.driver,stage=b.stage,deadline=b.deadline,fare=b.fare,km=b.km,per_km=b.per_km,
  hours=b.hours,per_hour=b.per_hour,terms=b.terms,claimed=b.claimed,paid=b.paid,extra=b.extra,refund=b.refund,
  start_km=b.start_km,end_km=b.end_km,started=b.started,finished=b.finished,incident=b.incident,disputed=b.disputed
  where site=s and id=b.id;
 insert into rental.history(site,trip,actor,action,detail) values(s,b.id,case when staff then member end,op,note);
 return jsonb_build_object('stage',b.stage);
end $$;
revoke all on function rental.command(uuid,text,jsonb,text) from public;
grant execute on function rental.command(uuid,text,jsonb,text) to authenticated,anon;

create function public.rental_command(p_site uuid,p_action text,p_data jsonb,p_token text)
returns jsonb language sql security invoker set search_path='' as $$
 select rental.command(p_site,p_action,p_data,p_token);
$$;
revoke all on function public.rental_command(uuid,text,jsonb,text) from public;
grant execute on function public.rental_command(uuid,text,jsonb,text) to anon,authenticated;
