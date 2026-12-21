-- Staged only. No template promotion, entitlement or merchant credentials.
create extension if not exists btree_gist;
create schema rental;
revoke all on schema rental from public, anon, authenticated;

create table rental.settings (
 site uuid primary key references public.sites(id) on delete restrict,
 expires timestamptz not null, self_drive boolean not null default false,
 chauffeur boolean not null default false, paused boolean not null default true,
 terms text not null default 'Review pickup, cancellation and deposit terms with the operator.',
 check (length(trim(terms)) between 10 and 1500)
);
create table rental.resources (
 site uuid references rental.settings, id uuid default gen_random_uuid(),
 kind text not null check(kind in ('car','driver')),
 label text not null check(length(trim(label)) between 2 and 80),
 rate bigint not null check(rate between 0 and 100000000),
 deposit bigint not null check(deposit between 0 and 100000000),
 available_from timestamptz not null, available_to timestamptz not null,
 ready_after timestamptz, active boolean not null default true, primary key(site,id), unique(site,label),
 check(available_to>available_from and (kind='driver' or rate>0))
);
create table rental.trips (
 site uuid references rental.settings, id uuid default gen_random_uuid(),
 renter uuid not null references auth.users(id) on delete restrict,
 contact text not null check(length(trim(contact)) between 2 and 80),
 phone text not null check(phone ~ '^[0-9]{10,15}$'),
 mode text not null check(mode in ('self','local','airport','outstation')),
 destination text not null check(length(destination)<=160 and (mode='self' or length(trim(destination))>=2)),
 car uuid not null, driver uuid, pickup timestamptz not null, finish timestamptz not null,
 revision bigint not null, terms text not null, fare bigint not null, deposit bigint not null,
 state text not null default 'requested', deadline timestamptz,
 reading integer, extra bigint, inspection jsonb, handover text, incident text,
 created timestamptz not null default now(), primary key(site,id),
 foreign key(site,car) references rental.resources, foreign key(site,driver) references rental.resources,
 check(isfinite(finish) and isfinite(pickup) and finish>pickup and finish-pickup<=interval '30 days'),
 check(fare between 0 and 3000000000 and deposit between 0 and 100000000),
 check(reading between 0 and 10000000 and extra between 0 and 1000000000)
);
create table rental.blocks (
 site uuid not null, resource uuid not null, trip uuid, slot tstzrange not null,
 reason text not null check(length(trim(reason)) between 1 and 120),
 foreign key(site,resource) references rental.resources,
 foreign key(site,trip) references rental.trips,
 check (not isempty(slot) and lower(slot)<upper(slot)),
 exclude using gist(site with =,resource with =,slot with &&)
);
create table rental.entries (
 site uuid not null, trip uuid not null, kind text not null,
 reference text not null check(reference ~ '^[A-Z0-9_-]{6,50}$'),
 amount bigint not null check(amount between 1 and 5000000000),
 actor uuid not null, recorded timestamptz not null default now(),
 foreign key(site,trip) references rental.trips, primary key(site,kind,reference),
 unique(site,trip,kind)
);
create unique index rental_transfer_once on rental.entries(site,reference) where kind <> 'report';
create table rental.events (
 site uuid not null, trip uuid, actor uuid not null, action text not null,
 happened timestamptz not null default clock_timestamp(), foreign key(site,trip) references rental.trips
);
create table rental.commands (
 site uuid references rental.settings, actor uuid, token uuid, action text not null,
 fingerprint text not null, primary key(site,actor,token)
);
revoke all on all tables in schema rental from public,anon,authenticated;
alter table rental.settings enable row level security;
alter table rental.resources enable row level security;
alter table rental.trips enable row level security;
alter table rental.blocks enable row level security;
alter table rental.entries enable row level security;
alter table rental.events enable row level security;
alter table rental.commands enable row level security;

-- Public catalogue contains no contact details, private schedules or driver names.
create function public.rental_catalogue(p_site uuid,p_version bigint) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('self',x.self_drive,'chauffeur',x.chauffeur,'terms',x.terms,
   'cars',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'label',r.label,'rate',r.rate,'deposit',r.deposit) order by r.label)
    from rental.resources r where r.site=x.site and active and kind='car' and available_to>now()),'[]'))
 from rental.settings x join public.sites s on s.id=x.site
 where x.site=p_site and not x.paused and x.expires>now() and s.published_version=p_version
 and s.template_id='tpl_rentanything_auto_v1' and s.template_version='1.0.0'
$$;
revoke all on function public.rental_catalogue(uuid,bigint) from public;
grant execute on function public.rental_catalogue(uuid,bigint) to anon,authenticated;

-- Serialize decisions per site before reading the clock. Exclusion constraint
-- protects individual cars and drivers even if two writers contend.
create function public.rental_desk(p_site uuid,p_action text,p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); op boolean; ver bigint; x rental.settings; t rental.trips; r rental.resources;
 stamp timestamptz; a timestamptz; b timestamptz; open_now boolean;
 token uuid; key_id uuid; ref text; amount bigint; days int; km int; fuel bigint;
begin
 if u is null or p_action is null or p_data is null or jsonb_typeof(p_data)<>'object' or octet_length(p_data::text)>8192 then raise exception 'Sign in or check input'; end if;
 select user_id=u,published_version into op,ver from public.sites where id=p_site
 and template_id='tpl_rentanything_auto_v1' and template_version='1.0.0' and content_schema_version=1 for update;
 if not found then raise exception 'Rental site unavailable'; end if;
 select * into x from rental.settings where site=p_site for update;
 if not found then raise exception 'Operator approval pending'; end if;
 stamp:=clock_timestamp();
 open_now:=not x.paused and x.expires>stamp and ver is not null;
 update rental.trips set state='expired' where site=p_site and state in ('offered','accepted','review')
 and (deadline<=stamp or (state<>'review' and (not open_now or revision<>ver or (case when mode='self' then not x.self_drive else not x.chauffeur end))));
 delete from rental.blocks bl using rental.trips tr where bl.site=p_site and tr.site=bl.site and tr.id=bl.trip and tr.state in ('cancelled','expired');
 if p_action<>'read' then
  token:=(p_data->>'token')::uuid;
  if token is null then raise exception 'Missing request key'; end if;
  insert into rental.commands values(p_site,u,token,p_action,md5(p_data::text)) on conflict do nothing;
  if not found then
   if not exists(select from rental.commands c where c.site=p_site and c.actor=u and c.token=(p_data->>'token')::uuid and c.action=p_action and c.fingerprint=md5(p_data::text)) then raise exception 'Request key reused'; end if;
   p_action:='read';
  end if;
 end if;
 if p_action not in ('read','request','accept','report','cancel') and not op then raise exception 'Operator required'; end if;
 if p_action in ('request','offer','accept') and not open_now then raise exception 'Intake paused'; end if;
 if p_action in ('resource','block','request') then
  a:=(p_data->>'start')::timestamptz; b:=(p_data->>'end')::timestamptz;
  if a is null or b is null or not isfinite(a) or not isfinite(b) or b<=a then raise exception 'Check times'; end if;
 end if;
 if p_action='rates' then
  update rental.resources set rate=(p_data->>'rate')::bigint,deposit=(p_data->>'deposit')::bigint where site=p_site and id=(p_data->>'resource')::uuid and kind='car';
  if not found then raise exception 'Car unavailable'; end if;
 elsif p_action='retire' then
  update rental.resources set active=false where site=p_site and id=(p_data->>'resource')::uuid
   and not exists(select from rental.blocks where site=p_site and resource=(p_data->>'resource')::uuid and upper(slot)>stamp);
  if not found then raise exception 'Resolve upcoming bookings first'; end if;
 elsif p_action='settings' then
  update rental.settings set paused=(p_data->>'paused')::boolean,terms=trim(p_data->>'terms') where site=p_site;
  update rental.trips set state='expired' where site=p_site and state in ('offered','accepted')
    and ((p_data->>'paused')::boolean or terms<>trim(p_data->>'terms'));
 elsif p_action='resource' then
  insert into rental.resources(site,kind,label,rate,deposit,available_from,available_to)
  values(p_site,p_data->>'kind',trim(p_data->>'label'),(p_data->>'rate')::bigint,(p_data->>'deposit')::bigint,a,b);
 elsif p_action='block' then
  insert into rental.blocks values(p_site,(p_data->>'resource')::uuid,null,tstzrange(a,b,'[)'),p_data->>'reason');
 elsif p_action='unblock' then
  delete from rental.blocks where site=p_site and resource=(p_data->>'resource')::uuid and trip is null and lower(slot)=(p_data->>'start')::timestamptz;
 elsif p_action='request' then
  if (p_data->>'revision')::bigint is distinct from ver or a<stamp+interval '31 minutes' or b>x.expires or
     (case when p_data->>'mode'='self' then not x.self_drive else not x.chauffeur end)
     or p_data ?| array['fare','deposit','rate'] then raise exception 'Check dates, service and published version'; end if;
  if not op and (select count(*) from rental.trips where site=p_site and renter=u and created>stamp-interval '1 hour')>=10 then raise exception 'Please wait before requesting another trip'; end if;
  select * into r from rental.resources where site=p_site and id=(p_data->>'car')::uuid and kind='car' and active and coalesce(ready_after,'-infinity')<=a and available_from<=a and available_to>=b+interval '1 hour';
  if not found or exists(select from rental.blocks where site=p_site and resource=r.id and slot && tstzrange(a,b+interval '1 hour','[)')) then raise exception 'Choose another car or time'; end if;
  days:=ceil(extract(epoch from b-a)/86400);
  insert into rental.trips(site,renter,contact,phone,mode,destination,car,pickup,finish,revision,terms,fare,deposit)
   values(p_site,u,trim(p_data->>'contact'),p_data->>'phone',p_data->>'mode',coalesce(p_data->>'destination',''),r.id,a,b,ver,x.terms,
    case when p_data->>'mode'='self' then r.rate*days else 0 end,case when p_data->>'mode'='self' then r.deposit else 0 end)
   returning id into key_id;
 elsif p_action<>'read' then
  select * into t from rental.trips where site=p_site and id=(p_data->>'trip')::uuid and (op or renter=u) for update;
  if not found then raise exception 'Trip unavailable'; end if;
  key_id:=t.id;
  ref:=upper(trim(p_data->>'reference')); amount:=(p_data->>'amount')::bigint;
  if p_action='settle' and t.state='returned' and exists(select from rental.entries e where e.site=p_site and e.trip=t.id and e.kind='credit' and e.amount=t.fare+t.extra) then
   update rental.trips set state='closed' where site=p_site and id=t.id;
  elsif p_action='offer' and t.state='requested' then
   if t.revision<>ver or t.terms<>x.terms or t.pickup<=stamp+interval '30 minutes' or t.finish>x.expires
     or (case when t.mode='self' then not x.self_drive else not x.chauffeur end) then raise exception 'Please request a new quote'; end if;
   if t.mode<>'self' then
    t.driver:=(p_data->>'driver')::uuid;
    if amount is null or amount<1 or not exists(select from rental.resources where site=p_site and id=t.driver and kind='driver' and active and coalesce(ready_after,'-infinity')<=t.pickup and available_from<=t.pickup and available_to>=t.finish+interval '1 hour') then raise exception 'Check driver shift and quote'; end if;
    t.fare:=amount;
   end if;
   if not exists(select from rental.resources where site=p_site and id=t.car and active and coalesce(ready_after,'-infinity')<=t.pickup and available_from<=t.pickup and available_to>=t.finish+interval '1 hour') then raise exception 'Vehicle unavailable'; end if;
   insert into rental.blocks select p_site,res,t.id,tstzrange(t.pickup,t.finish+interval '1 hour','[)'),'trip' from unnest(array[t.car,t.driver]) res where res is not null;
   update rental.trips set state='offered',deadline=stamp+interval '30 minutes',driver=t.driver,fare=t.fare where site=p_site and id=t.id;
  elsif p_action='accept' and t.state='offered' and t.renter=u and p_data->>'terms'=t.terms and (case when t.mode='self' then x.self_drive else x.chauffeur end) then
   update rental.trips set state='accepted' where site=p_site and id=t.id;
  elsif p_action='report' and t.state in ('accepted','expired','cancelled') and t.renter=u then
   insert into rental.entries values(p_site,t.id,'report',ref,amount,u,stamp);
   if t.state='accepted' then
    update rental.trips set state='review',deadline=least(t.deadline+interval '30 minutes',t.pickup) where site=p_site and id=t.id;
   end if;
  elsif p_action='verify' and t.state in ('review','expired','cancelled') then
   if p_data->>'checked' is distinct from 'true' then raise exception 'Verify evidence first'; end if;
   if not exists(select from rental.entries where site=p_site and trip=t.id and kind='report' and reference=ref and rental.entries.amount=(p_data->>'amount')::bigint) then raise exception 'Match recorded transfer'; end if;
   insert into rental.entries values(p_site,t.id,'credit',ref,amount,u,stamp);
   if t.state='review' and amount=t.fare+t.deposit and open_now and ver=t.revision and (case when t.mode='self' then x.self_drive else x.chauffeur end) then
    update rental.trips set state='confirmed',deadline=null where site=p_site and id=t.id;
   else
    update rental.trips set state='expired' where site=p_site and id=t.id;
   end if;
  elsif p_action='cancel' and (t.state in ('requested','offered','accepted') or (op and t.state='confirmed')) then
   update rental.trips set state='cancelled' where site=p_site and id=t.id;
  elsif p_action='pickup' and t.state='confirmed' and stamp>=t.pickup and stamp<t.finish and length(trim(p_data->>'note'))>=4 and p_data->>'checked'='true' then
   if exists(select from rental.resources where site=p_site and id=t.car and ready_after>stamp) or exists(select from rental.trips z where z.site=p_site and z.state='out' and (z.car=t.car or z.driver=t.driver)) then raise exception 'Previous trip still out'; end if;
   update rental.trips set state='out',reading=(p_data->>'km')::integer,handover=p_data->>'note' where site=p_site and id=t.id and p_data->>'km' is not null;
   if not found then raise exception 'Enter mileage'; end if;
  elsif p_action='incident' and t.state='out' and length(trim(p_data->>'note'))>=4 then
   update rental.trips set incident=concat_ws(E'\n',incident,p_data->>'note') where site=p_site and id=t.id;
  elsif p_action='extend' and t.state='out' and t.mode='self' then
   b:=(p_data->>'end')::timestamptz;
   if b is null or not open_now or b>x.expires or b<=t.finish or not exists(select from rental.resources where site=p_site and id=t.car and available_to>=b+interval '1 hour') then raise exception 'Check extension'; end if;
   days:=ceil(extract(epoch from t.finish-t.pickup)/86400);
   update rental.blocks set slot=tstzrange(t.pickup,b+interval '1 hour','[)') where site=p_site and trip=t.id;
   update rental.trips set finish=b,fare=(t.fare/days)*ceil(extract(epoch from b-t.pickup)/86400) where site=p_site and id=t.id;
  elsif p_action='return' and t.state='out' and length(trim(p_data->>'note'))>=4 then
   km:=(p_data->>'km')::integer-t.reading; fuel:=(p_data->>'fuel')::bigint;
   if km is null or km<0 or km>10000000 or fuel is null or fuel<0 then raise exception 'Review odometer and fuel'; end if;
   days:=ceil(extract(epoch from t.finish-t.pickup)/86400);
   update rental.trips set state='returned',inspection=jsonb_build_object('km',km,'fuel',case when t.mode='self' then fuel else 0 end,'notes',p_data->>'note'),
    extra=case when t.mode='self' then greatest(0,km-days*250)*800::bigint+fuel
      when t.mode='local' then greatest(0,km-80)*1500::bigint+greatest(0,ceil(extract(epoch from stamp-t.pickup)/3600)-8)*20000 else 0 end
   where site=p_site and id=t.id;
   delete from rental.blocks where site=p_site and trip=t.id;
   -- A late return must never fail because the next slot is reserved.
   -- Keep the turnaround timestamp independent of scheduled allocations.
   update rental.resources set ready_after=stamp+interval '1 hour' where site=p_site and id=t.car;
  elsif p_action in ('refund','balance') and t.state in ('returned','cancelled','expired') and p_data->>'checked'='true' then
   select e.amount-case when t.state='returned' then t.fare+t.extra else 0 end into fuel from rental.entries e where e.site=p_site and e.trip=t.id and e.kind='credit';
   if fuel is null or fuel=0 or amount<>abs(fuel) or (fuel>0)<>(p_action='refund') then raise exception 'Reconcile balance first'; end if;
   insert into rental.entries values(p_site,t.id,p_action,ref,amount,u,stamp);
   update rental.trips set state='closed' where site=p_site and id=t.id;
  else raise exception 'Action unavailable or deadline passed'; end if;
 end if;
 if p_action<>'read' then insert into rental.events values(p_site,key_id,u,p_action,stamp); end if;
 delete from rental.blocks bl using rental.trips tr where bl.site=p_site and tr.site=bl.site and tr.id=bl.trip and tr.state in ('cancelled','expired');
 return jsonb_build_object(
 'owner',op,'expired',x.expires<=stamp,'settings',(select to_jsonb(s) from rental.settings s where site=p_site),
 'resources',coalesce((select jsonb_agg(to_jsonb(z) order by label) from rental.resources z where site=p_site and op),'[]'),
 'blocks',coalesce((select jsonb_agg(jsonb_build_object('resource',resource,'start',lower(slot),'end',upper(slot),'reason',reason)) from rental.blocks where site=p_site and op and trip is null and upper(slot)>stamp),'[]'),
 'trips',coalesce((select jsonb_agg((to_jsonb(z)-'renter'-'driver')||jsonb_build_object('mine',z.renter=u,'vehicle',c.label,'overdue',z.state='out' and z.finish<stamp,
 'delayed',z.state='confirmed' and (c.ready_after>z.pickup or exists(select from rental.trips running where running.site=z.site and running.state='out' and running.finish<stamp and (running.car=z.car or running.driver=z.driver))),'driverName',case when op then d.label end,
 'entries',coalesce((select jsonb_agg(to_jsonb(e)-'actor') from rental.entries e where e.site=p_site and e.trip=z.id),'[]')))
 from rental.trips z join rental.resources c on c.site=z.site and c.id=z.car left join rental.resources d on d.site=z.site and d.id=z.driver
 where z.site=p_site and (op or z.renter=u)),'[]'));
end $$;
revoke all on function public.rental_desk(uuid,text,jsonb) from public,anon;
grant execute on function public.rental_desk(uuid,text,jsonb) to authenticated;
