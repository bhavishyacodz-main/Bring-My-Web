-- Read-only owner summary. Only the MFA-guarded server can call it.
-- No drafts, enquiry contents, payment credentials or UPI details are returned.
create or replace function public.owner_operations(p_search text, p_filter text, p_page integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin return (
with params as (
  select lower(left(trim(coalesce(p_search,'')),254)) as term,
    greatest(0,least(coalesce(p_page,0),100000)) as page
), live as (
  select c.created_at, c.amount_paise
  from public.billing_payment_captures c
  join public.billing_payment_attempts a on a.id=c.attempt_id and a.billing_order_id=c.billing_order_id
  where a.provider_mode='live' and c.disposition='fulfilled' and c.currency='INR'
), directory as materialized (
  select s.id,s.user_id as customer,s.public_id as reference,s.public_slug as address,
    s.name, s.template_id as template,s.updated_at,s.published_version is not null as published,
    u.email, d.site_id is not null as deleting,
    case when o.owner_id is not null and (o.expires_at is null or o.expires_at>coalesce(e.expires_at,'-infinity'))
      then 'complimentary_override' else e.source end as access,
    case when o.owner_id is not null and o.expires_at is null then null
      else greatest(o.expires_at,e.expires_at) end as ends,
    e.plan_duration_days as days, a.provider_mode as mode,
    exists(select 1 from private.billing_access_holds h join public.site_publish_entitlements x on x.id=h.entitlement_id
        where x.site_id=s.id and h.released_at is null) as held,
    exists(select 1 from public.site_publish_entitlements x where x.site_id=s.id and x.starts_at>now()) as scheduled
  from public.sites s
  join auth.users u on u.id=s.user_id
  left join public.site_deletion_requests d on d.site_id=s.id and d.status='pending'
  left join public.site_publish_account_overrides o on o.owner_id=s.user_id
    and o.starts_at<=now() and (o.expires_at is null or o.expires_at>now())
  left join lateral (
    select x.source,x.expires_at,x.plan_duration_days,x.payment_reference
    from public.site_publish_entitlements x
    where x.site_id=s.id and x.owner_id=s.user_id and x.starts_at<=now() and x.expires_at>now()
    order by x.expires_at desc,x.id limit 1
  ) e on true
  left join public.billing_payment_captures c on c.payment_id=e.payment_reference
  left join public.billing_payment_attempts a on a.id=c.attempt_id
), classified as materialized (
  select directory.*,
    (ends <= now()+interval '7 days' and not scheduled and not deleting) as expiring,
    (held or (coalesce(access='payment',false) and not published and not deleting)) as attention
  from directory
), matches as (
  select s.* from classified s cross join params p
  where (p.term='' or lower(s.email)=p.term or lower(s.reference)=p.term or lower(s.address)=p.term
    or s.id::text=p.term or s.customer::text=p.term or strpos(lower(s.name),p.term)>0
    or exists (select 1 from public.billing_orders b where b.site_id=s.id
      and p.term in (b.id::text,lower(b.razorpay_payment_id),lower(b.razorpay_order_id))))
  and case p_filter when 'expiring' then expiring when 'attention' then attention
    when 'paid' then access='payment' and mode='live'
    when 'inactive' then published and access is null when 'trial' then access='trial'
    else p_filter='all' end
), batch as (
  select * from matches order by attention desc nulls last,expiring desc nulls last,updated_at desc,id
  limit 12 offset (select page*12 from params)
)
select jsonb_build_object(
  'checked',now(),'websites',count(*),'customers',count(distinct customer),
  'paid',count(*) filter(where access='payment' and mode='live'),
  'attention',count(*) filter(where attention),'expiring',count(*) filter(where expiring),
  'gross',(select coalesce(sum(amount_paise),0) from live where created_at >=
    date_trunc('month',now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'),
  'refunds',(select count(*) from public.billing_refund_requests where status in ('pending','approved')),
  'payouts',(select count(*) from private.affiliate_ledger where state is not null and status in ('requested','processing','review')),
  'pending',(select count(*) from public.billing_payment_attempts where provider_mode='live' and provider_status in ('unknown','created','attempted') and created_at<now()-interval '15 minutes'),
  'lastCheck',(select max(last_reconciled_at) from public.billing_payment_attempts),
  'plans',(select count(*) from public.commercial_plan_catalog where is_active and template_id='tpl_skillbridge_education_v1'),
  'total',(select count(*) from matches),
  'rows',coalesce((select jsonb_agg(to_jsonb(batch) || jsonb_build_object('purchase',(
    select jsonb_build_object('reference',b.id,'amount',b.amount_due_inr,'status',b.status,
      'created',b.created_at,'payment',b.razorpay_payment_id,'providerOrder',b.razorpay_order_id,
      'mode',(select a.provider_mode from public.billing_payment_attempts a
        where a.billing_order_id=b.id order by a.created_at desc limit 1))
    from public.billing_orders b cross join params p
    where b.site_id=batch.id and b.owner_id=batch.customer
    order by coalesce(p.term in (b.id::text,lower(b.razorpay_payment_id),lower(b.razorpay_order_id)),false) desc,
      b.created_at desc,b.id limit 1
  )) order by attention desc nulls last,expiring desc nulls last,updated_at desc,id) from batch),'[]'::jsonb)
) from classified
); end;
$$;
revoke all on function public.owner_operations(text,text,integer) from public,anon,authenticated;
grant execute on function public.owner_operations(text,text,integer) to service_role;
