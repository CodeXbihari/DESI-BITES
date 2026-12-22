begin;

alter table public.customer_addresses
  add column phone_number text,
  add column latitude double precision,
  add column longitude double precision,
  add constraint customer_addresses_phone_valid check (
    phone_number is null or phone_number ~ '^\+[1-9][0-9]{7,14}$'
  ),
  add constraint customer_addresses_location_pair check (
    (latitude is null and longitude is null)
    or (latitude is not null and longitude is not null and latitude between -90 and 90 and longitude between -180 and 180)
  );

create function public.desii_save_address(
  address_id text, address_label text, line text, address_area text,
  address_city text, postal_code text, instructions text, contact_phone text,
  address_latitude double precision, address_longitude double precision
) returns void language plpgsql security definer set search_path = ''
as $$
declare caller text := desii_private.firebase_uid();
begin
  if caller is null then raise insufficient_privilege; end if;
  if address_label is null or address_label not in ('Home', 'Work', 'Other')
    or line is null or char_length(line) not between 1 and 400
    or address_area is null or char_length(address_area) not between 1 and 120
    or address_city is null or char_length(address_city) not between 1 and 120
    or postal_code is null or postal_code !~ '^[1-9][0-9]{5}$'
    or instructions is null or char_length(instructions) > 500
    or contact_phone is null or contact_phone !~ '^\+[1-9][0-9]{7,14}$'
    or ((address_latitude is null) <> (address_longitude is null))
    or (address_latitude is not null and (address_latitude not between -90 and 90 or address_longitude not between -180 and 180)) then
    raise invalid_parameter_value using message = 'Invalid delivery address, phone number or location';
  end if;
  insert into public.accounts (uid) values (caller) on conflict (uid) do nothing;
  insert into public.customer_addresses (uid, id, label, address_line, area, city, pincode,
      delivery_instructions, phone_number, latitude, longitude)
    values (caller, address_id, address_label, line, address_area, address_city, postal_code,
      instructions, contact_phone, address_latitude, address_longitude)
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

create or replace function public.desii_create_quote_with_destination(
  target_shop text, requested_items jsonb, address_id text,
  destination_latitude double precision, destination_longitude double precision
) returns jsonb language plpgsql security definer set search_path=''
as $$
declare
  result jsonb;
  caller text := desii_private.firebase_uid();
  address public.customer_addresses%rowtype;
  quoted desii_private.quotes%rowtype;
  address_snapshot jsonb;
  snapshot jsonb;
begin
  if caller is null then raise insufficient_privilege; end if;
  if destination_latitude is null or destination_longitude is null
    or destination_latitude not between -90 and 90 or destination_longitude not between -180 and 180 then
    raise invalid_parameter_value using message = 'Invalid drop-off coordinates';
  end if;
  select * into address from public.customer_addresses a where a.uid = caller and a.id = address_id;
  if not found then raise insufficient_privilege using message = 'Select one of your saved addresses'; end if;
  if address.phone_number is null then
    raise sqlstate 'P3005' using message = 'Add a delivery contact phone number to this address';
  end if;

  result := desii_private.create_quote(target_shop, requested_items, 'delivery', address_id, null,
    destination_latitude, destination_longitude);
  select * into quoted from desii_private.quotes q
  where q.id = result->>'quoteId' and q.customer_uid = caller and q.shop_id = target_shop
    and q.consumed_order_id is null
  for update;
  if not found then raise insufficient_privilege using message = 'Delivery quote could not be verified'; end if;

  address_snapshot := quoted.order_snapshot->'addressSnapshot' || jsonb_build_object(
    'phoneNumber', address.phone_number,
    'latitude', coalesce(address.latitude, destination_latitude),
    'longitude', coalesce(address.longitude, destination_longitude)
  );
  snapshot := quoted.order_snapshot || jsonb_build_object('addressSnapshot', address_snapshot);
  update desii_private.quotes set order_snapshot = snapshot
  where id = quoted.id and customer_uid = caller and consumed_order_id is null;

  delete from desii_private.quote_destinations d using desii_private.quotes q
  where d.quote_id = q.id and q.customer_uid = caller and q.consumed_order_id is null
    and q.expires_at <= statement_timestamp()
    and not exists (select 1 from desii_private.payment_intents p
      where p.quote_id = q.id and p.status in ('creating', 'pending', 'paid'));
  insert into desii_private.quote_destinations(quote_id, latitude, longitude)
  values (quoted.id, coalesce(address.latitude, destination_latitude), coalesce(address.longitude, destination_longitude));
  return result || jsonb_build_object('addressSnapshot', address_snapshot);
end;
$$;

revoke all on function public.desii_create_quote_with_destination(text,jsonb,text,double precision,double precision) from public, anon;
grant execute on function public.desii_create_quote_with_destination(text,jsonb,text,double precision,double precision) to authenticated;

commit;
