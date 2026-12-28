-- No triggers on checkout. Use the existing verified capture ledger as the source of truth.
create table private.affiliate_partners (
  user_id uuid primary key references auth.users(id) on delete cascade,
  code text not null unique default left(replace(gen_random_uuid()::text,'-',''),16),
  joined_at timestamptz not null default now()
);
create table private.affiliate_referrals (
  id uuid primary key default gen_random_uuid(),
  partner uuid not null references private.affiliate_partners(user_id) on delete cascade,
  customer uuid not null unique references auth.users(id) on delete cascade,
  accepted_at timestamptz not null default now(),
  check (partner <> customer)
);
create index affiliate_partner_activity on private.affiliate_referrals(partner,accepted_at desc);
create table private.affiliate_payouts (
  request_id uuid not null unique default gen_random_uuid(),
  referral uuid primary key references private.affiliate_referrals(id) on delete restrict,
  order_id uuid not null unique references public.billing_orders(id),
  amount bigint not null check(amount>0),
  upi text not null check(upi ~ '^[a-zA-Z0-9][a-zA-Z0-9._-]{1,99}@[a-zA-Z][a-zA-Z0-9.-]{1,63}$'),
  requested_at timestamptz not null default now(),
  state text not null check(state in ('requested','processing','paid','returned')),
  reviewer uuid, note text, reference text unique, updated_at timestamptz not null default now(),
  check ((state='paid') = (reference is not null))
);
create table private.affiliate_events (
  id uuid primary key default gen_random_uuid(), referral uuid not null,
  actor uuid not null, action text not null, detail text, happened_at timestamptz not null default now()
);
alter table private.affiliate_partners enable row level security;
alter table private.affiliate_referrals enable row level security;
alter table private.affiliate_payouts enable row level security;
alter table private.affiliate_events enable row level security;
revoke all on private.affiliate_partners,private.affiliate_referrals,private.affiliate_payouts,private.affiliate_events
  from public,anon,authenticated,service_role;

-- Select the first fulfilled live capture before considering any refunds.
-- A refund never makes a later renewal eligible. All amounts are integer paise.
create view private.affiliate_ledger as
select r.id,r.partner,r.accepted_at,p.code,s.order_id,s.sale_at,s.amount,
  s.sale_at+interval '7 days' as ready_at, q.request_id,q.upi,q.reference,q.note,q.reviewer,q.requested_at,q.state,
  case
    when q.referral is not null and (s.order_id is distinct from q.order_id or s.amount is distinct from q.amount) then 'review'
    when s.order_id is null then case when now()>=r.accepted_at+interval '30 days' then 'expired' else 'invited' end
    when s.status <> 'paid' or s.refund_status='completed' or s.flagged
      then case when q.state in ('paid','processing') or s.flagged then 'review' else 'reversed' end
    when s.refund_status is not null and s.refund_status <> 'rejected' then 'review'
    when q.state is not null then q.state
    when now()<s.sale_at+interval '7 days' then 'holding'
    else 'ready' end as status
from private.affiliate_referrals r
join private.affiliate_partners p on p.user_id=r.partner
left join private.affiliate_payouts q on q.referral=r.id
left join lateral (
  select b.id order_id,c.created_at sale_at,c.amount_paise/2 amount,b.status,f.status refund_status,
    (exists(select 1 from public.billing_provider_refund_events e where e.payment_id=c.payment_id and b.status='paid')
     or exists(select 1 from public.billing_payment_captures d where d.billing_order_id=b.id and d.disposition<>'fulfilled')) flagged
  from public.billing_orders b
  join public.billing_payment_captures c on c.billing_order_id=b.id and c.disposition='fulfilled'
  join public.billing_payment_attempts a on a.id=c.attempt_id and a.billing_order_id=b.id
  left join public.billing_refund_requests f on f.billing_order_id=b.id
  where b.owner_id=r.customer and a.provider_mode='live' and c.payment_id=b.razorpay_payment_id
    and b.razorpay_order_id=a.razorpay_order_id and c.currency='INR' and c.amount_paise=b.amount_due_inr::bigint*100
  order by c.created_at,c.payment_id limit 1
) s on s.sale_at>=r.accepted_at and s.sale_at<r.accepted_at+interval '30 days';
revoke all on private.affiliate_ledger from public,anon,authenticated,service_role;

create function public.affiliate_read(p_actor uuid, p_owner boolean, p_page int)
returns jsonb language sql stable security definer set search_path='' as $$
  with activity as materialized (
    select * from private.affiliate_ledger
    where (not p_owner and partner=p_actor) or (p_owner and state is not null)
  ), page as (
    select * from activity
    order by case when p_owner and status in ('processing','requested','review') then 0 else 1 end,
      coalesce(requested_at,accepted_at) desc,id
    limit 20 offset 20*least(greatest(p_page,0),100000)
  )
  select jsonb_build_object(
    'code',(select code from private.affiliate_partners where user_id=p_actor),
    'count',count(*),'sales',count(sale_at) filter(where status not in ('review','reversed')),
    'ready',coalesce(sum(amount) filter(where status in ('ready','returned')),0),
    'pending',coalesce(sum(amount) filter(where status in ('holding','requested','processing')),0),
    'paid',coalesce(sum(amount) filter(where state='paid'),0),
    'rows',coalesce((select jsonb_agg(jsonb_build_object(
      'id',case when p_owner then request_id else id end,'status',status,'amount',amount,'accepted',accepted_at,'ready',ready_at,
      'note',note,'reference',reference,'state',state,'requested',requested_at,
      'upi',case when p_owner then upi end, 'code',case when p_owner then code end,
      'mine',case when p_owner then reviewer=p_actor end,
      'order',case when p_owner then order_id end
    )) from page),'[]'::jsonb)
  ) from activity;
$$;

create function public.affiliate_action(p_actor uuid,p_action text,p_id uuid,p_value text)
returns text language plpgsql security definer set search_path='' as $$
declare
  v_partner uuid;
  v_row private.affiliate_ledger%rowtype;
  v_value text:=btrim(coalesce(p_value,''));
begin
  if p_actor is null or not exists(select from auth.users where id=p_actor) then return 'invalid'; end if;
  if p_action='join' then
    insert into private.affiliate_partners(user_id) values(p_actor) on conflict(user_id) do nothing;
    return 'joined';
  elsif p_action='accept' then
    select user_id into v_partner from private.affiliate_partners where code=v_value;
    if v_partner is null then return 'invalid'; end if;
    if v_partner=p_actor then return 'self'; end if;
    if exists(select from private.affiliate_referrals where customer=p_actor and partner=v_partner
      and accepted_at>now()-interval '30 days') then return 'accepted'; end if;
    if exists(select from public.billing_orders b where b.owner_id=p_actor and b.status in ('pending','paid','refunded'))
      then return 'existing'; end if;
    insert into private.affiliate_referrals(partner,customer) values(v_partner,p_actor) on conflict(customer) do nothing;
    if not found then return 'existing'; end if;
    return 'accepted';
  end if;
  if p_action in ('reserve','return','paid') then
    select referral into p_id from private.affiliate_payouts where request_id=p_id for update;
  end if;
  perform 1 from private.affiliate_referrals where id=p_id for update;
  if not found then return 'invalid'; end if;
  -- Serialize decisions with refund processing and re-read eligibility after locking.
  perform 1 from public.billing_orders where id=(select order_id from private.affiliate_ledger where id=p_id) for update;
  select * into v_row from private.affiliate_ledger where id=p_id;
  if p_action='request' and v_row.partner=p_actor and v_row.status in ('ready','returned') then
    if v_value !~ '^[a-zA-Z0-9][a-zA-Z0-9._-]{1,99}@[a-zA-Z][a-zA-Z0-9.-]{1,63}$' then return 'upi'; end if;
    insert into private.affiliate_payouts(referral,order_id,amount,upi,state)
    values(p_id,v_row.order_id,v_row.amount,v_value,'requested')
    on conflict(referral) do update set request_id=gen_random_uuid(),upi=excluded.upi,state='requested',note=null,reviewer=null,requested_at=now(),updated_at=now()
    where private.affiliate_payouts.state='returned';
    if not found then return 'stale'; end if;
  elsif p_action='request' then return 'stale';
  elsif p_actor=v_row.partner then return 'invalid';
  elsif p_action='reserve' and v_row.status='requested' then
    update private.affiliate_payouts set state='processing',reviewer=p_actor,updated_at=now() where referral=p_id;
  elsif p_action='paid' and v_row.status='processing' and v_row.reviewer=p_actor then
    if v_value !~ '^[0-9]{12}$' then return 'reference'; end if;
    update private.affiliate_payouts set state='paid',reference=v_value,updated_at=now() where referral=p_id;
  elsif p_action='return' and (v_row.status='requested' or (v_row.status='processing' and v_row.reviewer=p_actor)) then
    if length(v_value) not between 5 and 180 then return 'reason'; end if;
    update private.affiliate_payouts set state='returned',note=v_value,reviewer=p_actor,updated_at=now() where referral=p_id;
  else return 'stale';
  end if;
  insert into private.affiliate_events(referral,actor,action,detail)
    values(p_id,p_actor,p_action,case when p_action in ('return','paid') then v_value end);
  return 'saved';
exception when unique_violation then return 'duplicate';
end;
$$;
revoke all on function public.affiliate_read(uuid,boolean,int),public.affiliate_action(uuid,text,uuid,text)
  from public,anon,authenticated;
grant execute on function public.affiliate_read(uuid,boolean,int),public.affiliate_action(uuid,text,uuid,text) to service_role;
