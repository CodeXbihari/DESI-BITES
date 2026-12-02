begin;

create table desii_private.quote_destinations (
  quote_id public.desii_id primary key references desii_private.quotes(id) on delete cascade,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180)
);
alter table desii_private.quote_destinations enable row level security;
revoke all on desii_private.quote_destinations from public,anon,authenticated;

create function public.desii_create_quote_with_destination(target_shop text, requested_items jsonb,
  address_id text, destination_latitude double precision, destination_longitude double precision) returns jsonb
language plpgsql security definer set search_path=''
as $$
declare
  result jsonb;
begin
  if destination_latitude is null or destination_longitude is null
    or destination_latitude not between -90 and 90 or destination_longitude not between -180 and 180 then
    raise invalid_parameter_value using message='Invalid drop-off coordinates';
  end if;
  result := public.desii_create_quote(target_shop,requested_items,'delivery',address_id,null);
  delete from desii_private.quote_destinations d using desii_private.quotes q
    where d.quote_id=q.id and q.customer_uid=desii_private.firebase_uid()
      and q.consumed_order_id is null and q.expires_at<=statement_timestamp()
      and not exists (select 1 from desii_private.payment_intents p where p.quote_id=q.id and p.status in ('creating','pending','paid'));
  insert into desii_private.quote_destinations(quote_id,latitude,longitude)
    values(result->>'quoteId',destination_latitude,destination_longitude);
  return result;
end;
$$;

create function public.desii_delivery_destinations(target_shop text) returns jsonb
language sql stable security definer set search_path=''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('orderId',a.order_id,'latitude',d.latitude,'longitude',d.longitude)),'[]'::jsonb)
  from public.delivery_assignments a
  join public.orders o on o.id=a.order_id and o.shop_id=a.shop_id
  join desii_private.quotes q on q.consumed_order_id=o.id
  join desii_private.quote_destinations d on d.quote_id=q.id
  where a.shop_id=target_shop and a.partner_uid=desii_private.firebase_uid()
    and desii_private.is_shop_member(target_shop,'delivery')
    and a.status in ('picked_up','out_for_delivery') and o.payment_status='paid'
    and o.status not in ('cancelled','completed','rejected');
$$;

create function desii_private.purge_delivery_destination() returns trigger
language plpgsql security definer set search_path=''
as $$
begin
  if new.status in ('cancelled','completed','rejected') or new.payment_status='refunded' then
    delete from desii_private.quote_destinations d using desii_private.quotes q
      where d.quote_id=q.id and q.consumed_order_id=new.id;
  end if;
  return new;
end;
$$;
create trigger purge_delivery_destination after update of status,payment_status on public.orders
for each row execute function desii_private.purge_delivery_destination();

create function desii_private.purge_expired_delivery_destinations() returns void
language sql set search_path=''
as $$
  delete from desii_private.quote_destinations d using desii_private.quotes q
    where d.quote_id=q.id and q.consumed_order_id is null and q.expires_at<=statement_timestamp()-interval '1 day'
      and not exists (select 1 from desii_private.payment_intents p where p.quote_id=q.id and p.status='paid');
$$;

revoke all on function public.desii_create_quote_with_destination(text,jsonb,text,double precision,double precision),
  public.desii_delivery_destinations(text),desii_private.purge_delivery_destination(),
  desii_private.purge_expired_delivery_destinations() from public,anon,authenticated;
grant execute on function public.desii_create_quote_with_destination(text,jsonb,text,double precision,double precision),
  public.desii_delivery_destinations(text) to authenticated;
commit;
