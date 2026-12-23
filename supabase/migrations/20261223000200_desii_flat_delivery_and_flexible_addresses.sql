begin;

-- Allow customers to keep an address draft before they know every delivery detail.
alter table public.customer_addresses
  alter column pincode type text using pincode::text,
  alter column pincode drop not null,
  drop constraint customer_addresses_address_line_check,
  drop constraint customer_addresses_area_check,
  drop constraint customer_addresses_city_check;
alter table public.customer_addresses
  add constraint customer_addresses_address_line_check check (char_length(address_line) <= 400),
  add constraint customer_addresses_area_check check (char_length(area) <= 120),
  add constraint customer_addresses_city_check check (char_length(city) <= 120),
  add constraint customer_addresses_pincode_check check (pincode is null or pincode = '' or pincode ~ '^[1-9][0-9]{5}$');

create or replace function public.desii_save_address(
  address_id text, address_label text, line text, address_area text,
  address_city text, postal_code text, instructions text, contact_phone text,
  address_latitude double precision, address_longitude double precision
) returns void language plpgsql security definer set search_path = ''
as $$
declare caller text := desii_private.firebase_uid();
begin
  if caller is null then raise insufficient_privilege; end if;
  if address_label is null or address_label not in ('Home', 'Work', 'Other')
    or line is null or char_length(line) > 400
    or address_area is null or char_length(address_area) > 120
    or address_city is null or char_length(address_city) > 120
    or (postal_code is not null and postal_code <> '' and postal_code !~ '^[1-9][0-9]{5}$')
    or instructions is null or char_length(instructions) > 500
    or (contact_phone is not null and contact_phone <> '' and contact_phone !~ '^\+[1-9][0-9]{7,14}$')
    or ((address_latitude is null) <> (address_longitude is null))
    or (address_latitude is not null and (address_latitude not between -90 and 90 or address_longitude not between -180 and 180)) then
    raise invalid_parameter_value using message = 'Check the address, PIN code, phone number or location';
  end if;
  insert into public.accounts (uid) values (caller) on conflict (uid) do nothing;
  insert into public.customer_addresses (uid, id, label, address_line, area, city, pincode,
      delivery_instructions, phone_number, latitude, longitude)
    values (caller, address_id, address_label, line, address_area, address_city, nullif(postal_code, ''),
      instructions, nullif(contact_phone, ''), address_latitude, address_longitude)
    on conflict (uid, id) do update set label = excluded.label, address_line = excluded.address_line,
      area = excluded.area, city = excluded.city, pincode = excluded.pincode,
      delivery_instructions = excluded.delivery_instructions, phone_number = excluded.phone_number,
      latitude = excluded.latitude, longitude = excluded.longitude, updated_at = statement_timestamp();
end;
$$;

revoke all on function public.desii_save_address(text,text,text,text,text,text,text,text,double precision,double precision)
  from public, anon, authenticated;
grant execute on function public.desii_save_address(text,text,text,text,text,text,text,text,double precision,double precision)
  to authenticated;

-- Delivery pricing: flat ₹30 for every delivery order.
-- Keep address eligibility and radius/service-zone checks, but do not use
-- distance, configured zone fees, free-delivery thresholds, or minimum-order
-- fields to calculate or block the delivery price.
create or replace function desii_private.create_quote(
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
    else
      select z.* into zone from public.delivery_zones z
        join public.delivery_zone_pincodes p on (p.shop_id, p.zone_id) = (z.shop_id, z.id)
        where z.shop_id = target_shop and p.pincode = address.pincode and z.active and p.zone_active;
      if not found then raise check_violation using message = 'This address is outside the delivery area'; end if;
    end if;
    fee := 3000;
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
    values (quote_id, target_shop, caller, 'flat-delivery-30-v2',
      jsonb_build_object('items', requested_items, 'fulfillment', fulfillment, 'addressId', address_id, 'pickupAt', pickup_at),
      quote_snapshot, (subtotal + fee)::public.desii_paise, changed, expires);
  return quote_snapshot || jsonb_build_object('quoteId', quote_id, 'policyId', 'flat-delivery-30-v2', 'expiresAt', expires);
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
begin
  if caller is null then raise insufficient_privilege; end if;
  if destination_latitude is null or destination_longitude is null
    or destination_latitude not between -90 and 90 or destination_longitude not between -180 and 180 then
    raise invalid_parameter_value using message = 'Invalid drop-off coordinates';
  end if;
  result := desii_private.create_quote(target_shop, requested_items, 'delivery', address_id, null,
    destination_latitude, destination_longitude);
  select * into quoted from desii_private.quotes q
  where q.id = result->>'quoteId' and q.customer_uid = caller and q.shop_id = target_shop
    and q.consumed_order_id is null
  for update;
  if not found then raise insufficient_privilege using message = 'Delivery quote could not be verified'; end if;

  delete from desii_private.quote_destinations d using desii_private.quotes q
  where d.quote_id = q.id and q.customer_uid = caller and q.consumed_order_id is null
    and q.expires_at <= statement_timestamp()
    and not exists (select 1 from desii_private.payment_intents p
      where p.quote_id = q.id and p.status in ('creating', 'pending', 'paid'));
  insert into desii_private.quote_destinations(quote_id, latitude, longitude)
  values (quoted.id, destination_latitude, destination_longitude);
  return result;
end;
$$;

revoke all on function public.desii_create_quote_with_destination(text,jsonb,text,double precision,double precision) from public, anon;
grant execute on function public.desii_create_quote_with_destination(text,jsonb,text,double precision,double precision) to authenticated;

commit;
