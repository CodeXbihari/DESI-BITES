begin;

create function public.desii_order_counts(target_shop text, period text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  start_at timestamptz;
  local_now timestamp := statement_timestamp() at time zone 'Asia/Kolkata';
begin
  if not desii_private.is_shop_member(target_shop, 'owner') then raise insufficient_privilege; end if;
  start_at := (case period when 'today' then date_trunc('day', local_now)
    when 'week' then date_trunc('week', local_now)
    when 'month' then date_trunc('month', local_now)
    when 'all' then timestamp '1970-01-01' end) at time zone 'Asia/Kolkata';
  if start_at is null then raise invalid_parameter_value; end if;
  return (select jsonb_build_object('total', coalesce(sum(amount),0)) || coalesce(jsonb_object_agg(status, amount), '{}'::jsonb) from
    (select o.status, count(*) as amount from public.orders o
      where shop_id = target_shop and o.created_at >= start_at group by o.status) bucket);
end;
$$;

create function public.desii_delivery_team(target_shop text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not desii_private.is_shop_member(target_shop, 'owner') then raise insufficient_privilege; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('uid', m.uid, 'data',
    jsonb_build_object('role', m.role, 'active', m.active, 'grantedBy', m.granted_by,
      'grantedAt', jsonb_build_object('seconds',floor(extract(epoch from m.granted_at)),
        'nanoseconds',extract(microseconds from m.granted_at)::bigint % 1000000 * 1000),
      'displayName', c.display_name, 'phoneNumber', c.phone_number)) order by m.granted_at desc), '[]'::jsonb)
    from public.shop_members m left join desii_private.staff_contacts c on c.shop_id=m.shop_id and c.uid=m.uid
    where m.shop_id=target_shop and m.role='delivery');
end;
$$;

revoke all on function public.desii_order_counts(text,text), public.desii_delivery_team(text) from public, anon, authenticated;
grant execute on function public.desii_order_counts(text,text), public.desii_delivery_team(text) to authenticated;


create function public.desii_owns_active_location(target_order text, location_kind public.desii_fulfillment) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from desii_private.location_shares
    where order_id = target_order and kind = location_kind and active and expires_at > statement_timestamp()
      and owner_uid = desii_private.firebase_uid()
      and owner_uid = desii_private.location_actor(target_order, location_kind));
$$;
revoke all on function public.desii_owns_active_location(text,public.desii_fulfillment) from public, anon, authenticated;
grant execute on function public.desii_owns_active_location(text,public.desii_fulfillment) to authenticated;

commit;
