begin;

create index quotes_customer_created on desii_private.quotes (customer_uid, created_at desc);

create function public.desii_create_quote(
  target_shop text, requested_items jsonb, fulfillment public.desii_fulfillment,
  address_id text default null, pickup_at timestamptz default null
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
    select z.* into zone from public.delivery_zones z
      join public.delivery_zone_pincodes p on (p.shop_id, p.zone_id) = (z.shop_id, z.id)
      where z.shop_id = target_shop and p.pincode = address.pincode and z.active and p.zone_active;
    if not found or not shop.delivery_enabled then raise check_violation using message = 'This address is outside the delivery area'; end if;
    if zone.minimum_order_paise > subtotal then raise check_violation using message = 'Delivery minimum not met'; end if;
    if zone.free_delivery_threshold_paise is null or subtotal < zone.free_delivery_threshold_paise then fee := zone.fee_paise; end if;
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

create function public.desii_confirm_paid_order(target_quote text, submission_key text)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  caller text := desii_private.firebase_uid();
  quote desii_private.quotes%rowtype;
  payment desii_private.payment_intents%rowtype;
  prior desii_private.order_submissions%rowtype;
  stored jsonb;
  receipt text;
  new_order text := replace(gen_random_uuid()::text, '-', '');
  changed timestamptz := statement_timestamp();
begin
  if caller is null then raise insufficient_privilege; end if;
  if submission_key is null or submission_key !~ '^[A-Za-z0-9_-]{32,128}$' then
    raise invalid_parameter_value using message = 'A stable submission key is required';
  end if;
  receipt := encode(sha256(convert_to(caller || ':' || submission_key, 'UTF8')), 'hex');
  perform 1 from public.accounts where uid = caller for update;
  select * into prior from desii_private.order_submissions where id = receipt;
  if found then
    if prior.quote_id <> target_quote then raise unique_violation using message = 'Key belongs to another quote'; end if;
    return prior.order_id;
  end if;
  select * into quote from desii_private.quotes where id = target_quote and customer_uid = caller for update;
  if not found then raise insufficient_privilege using message = 'Your checkout quote was not found'; end if;
  if quote.consumed_order_id is not null then
    raise check_violation using message = 'Quote was already used; retry with the original submission key';
  end if;
  select * into payment from desii_private.payment_intents where quote_id = target_quote for update;
  if not found or payment.status <> 'paid' or payment.verified_at is null
    or payment.created_at < quote.created_at or payment.created_at >= quote.expires_at
    or payment.amount_paise <> quote.amount_paise or payment.order_id is not null then
    raise check_violation using message = 'Verified payment required';
  end if;
  stored := quote.order_snapshot;
  insert into public.orders (id, shop_id, customer_uid, fulfillment, status, status_version, payment_status,
    subtotal_paise, discount_paise, delivery_fee_paise, total_paise, address_snapshot, estimated_pickup_at, pickup_status, created_at, updated_at)
  values (new_order, quote.shop_id, caller, (stored->>'fulfillment')::public.desii_fulfillment, 'placed', 1, 'paid',
    (stored->>'subtotalPaise')::bigint, (stored->>'discountPaise')::bigint, (stored->>'deliveryFeePaise')::bigint,
    quote.amount_paise, nullif(stored->'addressSnapshot', 'null'::jsonb), (stored->>'estimatedPickupAt')::timestamptz,
    stored->>'pickupStatus', changed, changed);
  insert into public.order_items (order_id, shop_id, position, menu_item_id, name_snapshot, image_asset_key,
    unit_price_paise, quantity, line_total_paise, menu_revision)
    select new_order, quote.shop_id, line.ordinality::smallint, line.value->>'menuItemId', line.value->>'nameSnapshot',
      line.value->>'imageAssetKey', (line.value->>'unitPricePaise')::bigint, (line.value->>'quantity')::integer,
      (line.value->>'lineTotalPaise')::bigint, (line.value->>'menuRevision')::integer
    from jsonb_array_elements(stored->'items') with ordinality line(value, ordinality);
  insert into public.order_status_history (order_id, version, to_status, actor_uid, actor_role, created_at)
    values (new_order, 1, 'placed', caller, 'customer', changed);
  update desii_private.quotes set consumed_order_id = new_order where id = target_quote;
  update desii_private.payment_intents set order_id = new_order, updated_at = changed, consumed_at = changed where id = payment.id;
  insert into desii_private.order_submissions (id, customer_uid, quote_id, order_id, created_at)
    values (receipt, caller, target_quote, new_order, changed);
  return new_order;
end;
$$;

revoke all on function
  public.desii_create_quote(text, jsonb, public.desii_fulfillment, text, timestamptz),
  public.desii_confirm_paid_order(text, text)
  from public, anon, authenticated;
grant execute on function
  public.desii_create_quote(text, jsonb, public.desii_fulfillment, text, timestamptz),
  public.desii_confirm_paid_order(text, text)
  to authenticated;

commit;
