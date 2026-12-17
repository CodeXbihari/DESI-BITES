begin;

-- Delivery is charged at ₹7 per kilometre, pro-rated to the nearest paisa,
-- using straight-line distance between the configured shop location and the
-- customer-confirmed drop-off point. The server quote remains authoritative.
create or replace function public.desii_create_quote(
  target_shop text, requested_items jsonb, fulfillment public.desii_fulfillment,
  address_id text default null, pickup_at timestamptz default null
) returns jsonb language plpgsql security definer set search_path=''
as $$
begin
  if fulfillment = 'delivery' then
    raise sqlstate 'P3001' using message = 'Confirm your drop-off location to calculate the delivery charge';
  end if;
  return desii_private.create_quote(target_shop, requested_items, fulfillment, address_id, pickup_at, null, null);
end;
$$;

create or replace function public.desii_create_quote_with_destination(
  target_shop text, requested_items jsonb, address_id text,
  destination_latitude double precision, destination_longitude double precision
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
  result jsonb;
  caller text := desii_private.firebase_uid();
  quoted desii_private.quotes%rowtype;
  shop_lat double precision;
  shop_lon double precision;
  haversine double precision;
  distance_meters double precision;
  fee_paise public.desii_paise;
  new_total numeric;
  snapshot jsonb;
begin
  if caller is null then raise insufficient_privilege; end if;
  if destination_latitude is null or destination_longitude is null
    or destination_latitude not between -90 and 90 or destination_longitude not between -180 and 180 then
    raise invalid_parameter_value using message = 'Invalid drop-off coordinates';
  end if;

  -- Retain all existing server checks for address ownership, delivery zones,
  -- minimum order, shop availability and radius before applying the fee.
  result := desii_private.create_quote(target_shop, requested_items, 'delivery', address_id, null,
    destination_latitude, destination_longitude);

  select s.latitude, s.longitude into shop_lat, shop_lon
  from public.shops s where s.id = target_shop;
  if shop_lat is null or shop_lon is null then
    raise sqlstate 'P3004' using message = 'The shop location is not configured for distance-based delivery';
  end if;

  haversine := power(sin(radians(destination_latitude - shop_lat) / 2), 2)
    + cos(radians(shop_lat)) * cos(radians(destination_latitude))
    * power(sin(radians(destination_longitude - shop_lon) / 2), 2);
  distance_meters := 12742000 * asin(sqrt(least(1::double precision, greatest(0::double precision, haversine))));
  fee_paise := round(distance_meters::numeric * 700 / 1000)::public.desii_paise;

  select * into quoted from desii_private.quotes q
  where q.id = result->>'quoteId' and q.customer_uid = caller and q.shop_id = target_shop
    and q.consumed_order_id is null
  for update;
  if not found then raise insufficient_privilege using message = 'Delivery quote could not be verified'; end if;

  snapshot := quoted.order_snapshot || jsonb_build_object('deliveryFeePaise', fee_paise);
  new_total := (snapshot->>'subtotalPaise')::numeric - (snapshot->>'discountPaise')::numeric + fee_paise;
  snapshot := snapshot || jsonb_build_object('totalPaise', new_total);
  update desii_private.quotes
  set order_snapshot = snapshot, amount_paise = new_total::public.desii_paise
  where id = quoted.id and customer_uid = caller and consumed_order_id is null;

  delete from desii_private.quote_destinations d using desii_private.quotes q
  where d.quote_id = q.id and q.customer_uid = caller and q.consumed_order_id is null
    and q.expires_at <= statement_timestamp()
    and not exists (select 1 from desii_private.payment_intents p
      where p.quote_id = q.id and p.status in ('creating', 'pending', 'paid'));
  insert into desii_private.quote_destinations(quote_id, latitude, longitude)
  values (quoted.id, destination_latitude, destination_longitude);

  return result || jsonb_build_object('deliveryFeePaise', fee_paise, 'totalPaise', new_total);
end;
$$;

revoke all on function public.desii_create_quote(text,jsonb,public.desii_fulfillment,text,timestamptz),
  public.desii_create_quote_with_destination(text,jsonb,text,double precision,double precision) from public, anon;
grant execute on function public.desii_create_quote(text,jsonb,public.desii_fulfillment,text,timestamptz),
  public.desii_create_quote_with_destination(text,jsonb,text,double precision,double precision) to authenticated;

commit;
