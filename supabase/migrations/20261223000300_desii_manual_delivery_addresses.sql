begin;

-- Customers may place delivery orders with a complete typed address. GPS is
-- optional and remains available for precise courier navigation. Keep shop
-- delivery enablement, address ownership, and required contact details.
create or replace function desii_private.create_quote(
  target_shop text, requested_items jsonb, fulfillment public.desii_fulfillment,
  address_id text, pickup_at timestamptz, destination_latitude double precision, destination_longitude double precision
) returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  caller text := desii_private.firebase_uid();
  shop public.shops%rowtype;
  address public.customer_addresses%rowtype;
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
    if coalesce(nullif(btrim(address.address_line), ''), '') = ''
      or coalesce(nullif(btrim(address.area), ''), '') = ''
      or coalesce(address.pincode, '') !~ '^[1-9][0-9]{5}$'
      or coalesce(address.phone_number, '') !~ '^\+[1-9][0-9]{7,14}$' then
      raise invalid_parameter_value using message = 'Add the street address, area, six-digit PIN code, and delivery phone';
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
    values (quote_id, target_shop, caller, 'flat-delivery-30-manual-address-v1',
      jsonb_build_object('items', requested_items, 'fulfillment', fulfillment, 'addressId', address_id, 'pickupAt', pickup_at),
      quote_snapshot, (subtotal + fee)::public.desii_paise, changed, expires);
  return quote_snapshot || jsonb_build_object('quoteId', quote_id, 'policyId', 'flat-delivery-30-manual-address-v1', 'expiresAt', expires);
end;
$$;

commit;
