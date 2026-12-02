begin;

alter table public.shops
  add column delivery_radius_meters integer check (delivery_radius_meters > 0),
  add column delivery_minimum_paise public.desii_paise,
  add column delivery_fee_paise public.desii_paise,
  add constraint shops_radius_policy_valid check (
    (delivery_radius_meters is null and delivery_minimum_paise is null and delivery_fee_paise is null)
    or (delivery_radius_meters is not null and delivery_minimum_paise is not null
      and delivery_fee_paise is not null and latitude is not null and longitude is not null)
  );

create function desii_private.create_quote(
  target_shop text, requested_items jsonb, fulfillment public.desii_fulfillment,
  address_id text, pickup_at timestamptz, destination_latitude double precision, destination_longitude double precision
) returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  caller text := desii_private.firebase_uid();
  shop public.shops%rowtype;
  address public.customer_addresses%rowtype;
  zone public.delivery_zones%rowtype;
  lines jsonb;
  address_snapshot jsonb;
  quote_snapshot jsonb;
  subtotal numeric;
  fee public.desii_paise := 0;
  quote_id text := substr(replace(gen_random_uuid()::text, '-', ''), 1, 20);
  changed timestamptz := statement_timestamp();
  expires timestamptz := changed + interval '10 minutes';
begin
  if caller is null then raise insufficient_privilege; end if;
  if fulfillment is null or jsonb_typeof(requested_items) is distinct from 'array' then raise invalid_parameter_value; end if;
  if jsonb_array_length(requested_items) not between 1 and 100 or exists (
    select 1 from jsonb_array_elements(requested_items) value
    where jsonb_typeof(value) is distinct from 'object'
      or not (value ? 'menuItemId' and value ? 'quantity')
      or jsonb_typeof(value->'quantity') is distinct from 'number'
      or value->>'quantity' !~ '^[1-9][0-9]{0,9}$'
      or value->>'menuItemId' !~ '^[A-Za-z0-9_-]{1,128}$'
  ) then raise invalid_parameter_value using message = 'Supply 1 to 100 valid menu lines'; end if;
  if exists (select 1 from jsonb_array_elements(requested_items) value where (value->>'quantity')::numeric > 2147483647)
    or (select count(distinct value->>'menuItemId') from jsonb_array_elements(requested_items) value) <> jsonb_array_length(requested_items) then
    raise invalid_parameter_value using message = 'Invalid quantity or duplicate menu item';
  end if;
  insert into public.accounts (uid) values (caller) on conflict (uid) do nothing;
  perform 1 from public.accounts where uid = caller for update;
  if exists (select 1 from desii_private.quotes q where q.customer_uid = caller and q.created_at > changed - interval '1 second')
    or (select count(*) from desii_private.quotes q where q.customer_uid = caller and q.created_at > changed - interval '1 minute') >= 20 then
    raise sqlstate '54000' using message = 'Quote limit reached; wait before retrying';
  end if;

  select * into shop from public.shops where id = target_shop for share;
  if not found or not shop.accepts_orders or not (fulfillment = any(shop.fulfillment_options)) then
    raise check_violation using message = 'Shop is unavailable for this order';
  end if;
  select jsonb_agg(jsonb_build_object(
    'menuItemId', m.id, 'nameSnapshot', m.name, 'imageAssetKey', m.image_asset_key,
    'unitPricePaise', m.price_paise, 'quantity', (req.value->>'quantity')::integer,
    'lineTotalPaise', m.price_paise::numeric * (req.value->>'quantity')::integer,
    'menuRevision', m.revision
  ) order by req.ordinality), sum(m.price_paise::numeric * (req.value->>'quantity')::integer)
  into lines, subtotal
  from jsonb_array_elements(requested_items) with ordinality as req(value, ordinality)
  join public.menu_items m on m.shop_id = target_shop and m.id = req.value->>'menuItemId'
  join public.menu_categories c on (c.shop_id, c.id) = (m.shop_id, m.category_id)
  where m.available and m.published and c.is_active;
  if lines is null or jsonb_array_length(lines) <> jsonb_array_length(requested_items) then
    raise check_violation using message = 'A menu item is unavailable';
  end if;
  if fulfillment = 'delivery' then
    if pickup_at is not null or address_id is null then raise invalid_parameter_value; end if;
    select * into address from public.customer_addresses a where a.id = address_id and a.uid = caller;
    if not found then raise insufficient_privilege using message = 'Select a saved address you own'; end if;
    if not shop.delivery_enabled then raise check_violation using message = 'Delivery is currently unavailable'; end if;
    if shop.delivery_radius_meters is not null then
      if destination_latitude is null or destination_longitude is null then
        raise sqlstate 'P3001' using message = 'Add a drop-off pin to check delivery distance';
      end if;
      if 12742000 * asin(sqrt(least(1,
        power(sin(radians(destination_latitude-shop.latitude)/2),2)
        + cos(radians(destination_latitude))*cos(radians(shop.latitude))*power(sin(radians(destination_longitude-shop.longitude)/2),2)
      ))) > shop.delivery_radius_meters then
        raise sqlstate 'P3002' using message = 'This drop-off pin is outside the delivery area';
      end if;
      if subtotal < shop.delivery_minimum_paise then
        raise sqlstate 'P3003' using message = format('The minimum delivery subtotal is ₹%s', to_char(shop.delivery_minimum_paise / 100.0, 'FM999999999999990.00'));
      end if;
      fee := shop.delivery_fee_paise;
    else
      select z.* into zone from public.delivery_zones z
        join public.delivery_zone_pincodes p on (p.shop_id, p.zone_id) = (z.shop_id, z.id)
        where z.shop_id = target_shop and p.pincode = address.pincode and z.active and p.zone_active;
      if not found then raise check_violation using message = 'This address is outside the delivery area'; end if;
      if zone.minimum_order_paise > subtotal then raise check_violation using message = 'Delivery minimum not met'; end if;
      if zone.free_delivery_threshold_paise is null or subtotal < zone.free_delivery_threshold_paise then fee := zone.fee_paise; end if;
    end if;
    address_snapshot := jsonb_build_object('label', address.label, 'addressLine', address.address_line, 'area', address.area,
      'city', address.city, 'pincode', address.pincode, 'deliveryInstructions', address.delivery_instructions);
  elsif address_id is not null or pickup_at < changed - interval '5 minutes' or pickup_at > changed + interval '24 hours' then
    raise invalid_parameter_value using message = 'Invalid pickup address or time';
  end if;
  quote_snapshot := jsonb_build_object('items', lines, 'currency', 'INR', 'fulfillment', fulfillment,
    'addressSnapshot', address_snapshot, 'subtotalPaise', subtotal::public.desii_paise, 'discountPaise', 0,
    'deliveryFeePaise', fee, 'totalPaise', (subtotal + fee)::public.desii_paise);
  if pickup_at is not null then quote_snapshot := quote_snapshot || jsonb_build_object('estimatedPickupAt', pickup_at, 'pickupStatus', 'awaiting_collection'); end if;
  insert into desii_private.quotes (id, shop_id, customer_uid, policy_id, request_snapshot, order_snapshot, amount_paise, created_at, expires_at)
    values (quote_id, target_shop, caller, 'owner-configured-v1',
      jsonb_build_object('items', requested_items, 'fulfillment', fulfillment, 'addressId', address_id, 'pickupAt', pickup_at),
      quote_snapshot, (subtotal + fee)::public.desii_paise, changed, expires);
  return quote_snapshot || jsonb_build_object('quoteId', quote_id, 'policyId', 'owner-configured-v1', 'expiresAt', expires);
end;
$$;

create or replace function public.desii_create_quote(
  target_shop text, requested_items jsonb, fulfillment public.desii_fulfillment,
  address_id text default null, pickup_at timestamptz default null
) returns jsonb language sql security definer set search_path=''
as $$
  select desii_private.create_quote(target_shop,requested_items,fulfillment,address_id,pickup_at,null,null);
$$;

create or replace function public.desii_create_quote_with_destination(target_shop text, requested_items jsonb,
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
  result := desii_private.create_quote(target_shop,requested_items,'delivery',address_id,null,destination_latitude,destination_longitude);
  delete from desii_private.quote_destinations d using desii_private.quotes q
    where d.quote_id=q.id and q.customer_uid=desii_private.firebase_uid()
      and q.consumed_order_id is null and q.expires_at<=statement_timestamp()
      and not exists (select 1 from desii_private.payment_intents p where p.quote_id=q.id and p.status in ('creating','pending','paid'));
  insert into desii_private.quote_destinations(quote_id,latitude,longitude)
    values(result->>'quoteId',destination_latitude,destination_longitude);
  return result;
end;
$$;

create or replace function public.desii_edit_shop(target_shop text, expected_at timestamptz, patch jsonb) returns void
language plpgsql security definer set search_path=''
as $$
declare
  current_shop public.shops%rowtype;
  zone jsonb;
  new_delivery boolean;
begin
  perform desii_private.lock_owner(target_shop);
  select * into current_shop from public.shops where id=target_shop for update;
  if not found or current_shop.updated_at is distinct from expected_at then raise serialization_failure using message='Shop changed; refresh first'; end if;
  if jsonb_typeof(patch) is distinct from 'object' or patch='{}' or
    patch - 'acceptsOrders' - 'deliveryEnabled' - 'shopLocation' - 'deliveryZones' <> '{}'::jsonb
    or (patch ? 'acceptsOrders' and jsonb_typeof(patch->'acceptsOrders') is distinct from 'boolean')
    or (patch ? 'deliveryEnabled' and jsonb_typeof(patch->'deliveryEnabled') is distinct from 'boolean')
    or (patch ? 'shopLocation' and patch->'shopLocation' <> 'null'::jsonb and
      (jsonb_typeof(patch->'shopLocation'->'latitude') is distinct from 'number' or jsonb_typeof(patch->'shopLocation'->'longitude') is distinct from 'number')) then
    raise invalid_parameter_value;
  end if;
  if patch ? 'deliveryZones' then
    if jsonb_typeof(patch->'deliveryZones') is distinct from 'array'
      or jsonb_array_length(patch->'deliveryZones')>200 then raise invalid_parameter_value; end if;
    delete from public.delivery_zone_pincodes where shop_id=target_shop;
    delete from public.delivery_zones where shop_id=target_shop;
    for zone in select value from jsonb_array_elements(patch->'deliveryZones') loop
      if jsonb_typeof(zone->'pincodes') is distinct from 'array' or jsonb_array_length(zone->'pincodes') not between 1 and 500
        or jsonb_typeof(zone->'isActive') is distinct from 'boolean' or jsonb_typeof(zone->'feePaise') is distinct from 'number'
        or exists(select 1 from jsonb_array_elements(zone->'pincodes') item where jsonb_typeof(item) <> 'string') then
        raise invalid_parameter_value;
      end if;
      insert into public.delivery_zones(shop_id,id,name,fee_paise,free_delivery_threshold_paise,minimum_order_paise,active)
        values(target_shop,zone->>'id',zone->>'name',(zone->>'feePaise')::bigint,(zone->>'freeDeliveryThresholdPaise')::bigint,
          (zone->>'minimumOrderPaise')::bigint,(zone->>'isActive')::boolean);
      insert into public.delivery_zone_pincodes(shop_id,zone_id,zone_active,pincode)
        select target_shop,zone->>'id',(zone->>'isActive')::boolean,pincode
        from jsonb_array_elements_text(zone->'pincodes') pincode;
    end loop;
  end if;
  new_delivery := coalesce((patch->>'deliveryEnabled')::boolean,current_shop.delivery_enabled);
  if new_delivery and current_shop.delivery_radius_meters is null and not exists(select 1 from public.delivery_zone_pincodes where shop_id=target_shop and zone_active) then
    raise check_violation using message='Configure an active delivery zone first';
  end if;
  update public.shops set accepts_orders=coalesce((patch->>'acceptsOrders')::boolean,current_shop.accepts_orders),delivery_enabled=new_delivery,
    latitude=case when patch ? 'shopLocation' then (patch->'shopLocation'->>'latitude')::double precision else current_shop.latitude end,
    longitude=case when patch ? 'shopLocation' then (patch->'shopLocation'->>'longitude')::double precision else current_shop.longitude end,
    updated_at=statement_timestamp() where id=target_shop;
end;
$$;

revoke all on function desii_private.create_quote(text,jsonb,public.desii_fulfillment,text,timestamptz,double precision,double precision)
  from public,anon,authenticated;
commit;
