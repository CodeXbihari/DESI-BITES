begin;

create function public.desii_advance_order(
  target_order text, expected_version integer, next_status public.desii_order_status
) returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  caller text := desii_private.firebase_uid();
  current_order public.orders%rowtype;
  previous_event public.order_status_history%rowtype;
  changed timestamptz := statement_timestamp();
begin
  select * into current_order from public.orders where id = target_order for update;
  if not found or not desii_private.is_shop_member(current_order.shop_id, 'owner') then
    raise insufficient_privilege using message = 'Active shop owner access required';
  end if;
  if expected_version is null or expected_version < 1 or next_status is null then
    raise invalid_parameter_value using message = 'Supply a valid order version and status';
  end if;
  select * into previous_event from public.order_status_history
    where order_id = target_order and version = expected_version + 1;
  if found and previous_event.actor_uid = caller and previous_event.to_status = next_status then return false; end if;
  if current_order.status_version <> expected_version then
    raise serialization_failure using message = 'Order changed; refresh before retrying';
  end if;
  if next_status <> 'rejected' and current_order.payment_status <> 'paid' then
    raise check_violation using message = 'Verified payment required';
  end if;
  if not ((current_order.status = 'placed' and next_status in ('accepted', 'rejected'))
    or (current_order.status = 'accepted' and next_status = 'preparing')
    or (current_order.status = 'preparing' and next_status = 'packed')
    or (current_order.status = 'packed' and next_status = 'food_ready')) then
    raise check_violation using message = 'Invalid kitchen status transition';
  end if;
  update public.orders set status = next_status, status_version = expected_version + 1, updated_at = changed
    where id = target_order;
  insert into public.order_status_history (order_id, version, from_status, to_status, actor_uid, actor_role, created_at)
    values (target_order, expected_version + 1, current_order.status, next_status, caller, 'owner', changed);
  return true;
end;
$$;

create function public.desii_assign_delivery(target_order text, partner text, expected_version integer)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  caller text := desii_private.firebase_uid();
  current_order public.orders%rowtype;
  prior public.delivery_assignments%rowtype;
  version integer;
  changed timestamptz := statement_timestamp();
begin
  select * into current_order from public.orders where id = target_order for update;
  if not found or not desii_private.is_shop_member(current_order.shop_id, 'owner') then
    raise insufficient_privilege using message = 'Active shop owner access required';
  end if;
  if current_order.fulfillment <> 'delivery' or current_order.status <> 'food_ready' or current_order.payment_status <> 'paid' then
    raise check_violation using message = 'Only ready, paid delivery orders can be assigned';
  end if;
  perform 1 from public.shop_members m
    where m.shop_id = current_order.shop_id and m.uid = partner and m.role = 'delivery' and m.active for share;
  if not found then raise check_violation using message = 'Select an active delivery agent'; end if;
  select * into prior from public.delivery_assignments where order_id = target_order;
  if prior.partner_uid = partner and prior.status = 'assigned' and prior.status_version = expected_version + 1 then
    return prior.status_version;
  end if;
  if expected_version is null or coalesce(prior.status_version, 0) <> expected_version then
    raise serialization_failure using message = 'Assignment changed; refresh before retrying';
  end if;
  if prior.status in ('picked_up', 'out_for_delivery', 'delivered') then
    raise check_violation using message = 'A delivery already in transit cannot be reassigned';
  end if;
  version := expected_version + 1;
  insert into public.delivery_assignments (order_id, shop_id, partner_uid, status, status_version)
  values (target_order, current_order.shop_id, partner, 'assigned', version)
  on conflict (order_id) do update set partner_uid = excluded.partner_uid, status = excluded.status, status_version = excluded.status_version;
  insert into desii_private.delivery_history (order_id, version, from_status, to_status, actor_uid, created_at)
    values (target_order, version, prior.status, 'assigned', caller, changed);
  update desii_private.location_shares
    set active = false, latitude = null, longitude = null, accuracy_m = null, expires_at = changed, updated_at = changed
    where order_id = target_order and kind = 'delivery' and active;
  return version;
end;
$$;

create function public.desii_advance_delivery(target_order text, expected_version integer, next_status public.desii_delivery_status)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  caller text := desii_private.firebase_uid();
  current_order public.orders%rowtype;
  delivery public.delivery_assignments%rowtype;
  previous_event desii_private.delivery_history%rowtype;
  changed timestamptz := statement_timestamp();
begin
  select * into current_order from public.orders where id = target_order for update;
  select * into delivery from public.delivery_assignments where order_id = target_order;
  if not found or caller is null or delivery.partner_uid <> caller
    or not desii_private.is_shop_member(current_order.shop_id, 'delivery') then
    raise insufficient_privilege using message = 'Active delivery assignment required';
  end if;
  if expected_version is null or expected_version < 1 or next_status is null then
    raise invalid_parameter_value using message = 'Supply a valid delivery version and status';
  end if;
  if current_order.fulfillment <> 'delivery' or current_order.payment_status <> 'paid' then
    raise check_violation using message = 'Verified paid delivery order required';
  end if;
  select * into previous_event from desii_private.delivery_history
    where order_id = target_order and version = expected_version + 1;
  if found and previous_event.actor_uid = caller and previous_event.to_status = next_status then return false; end if;
  if delivery.status_version <> expected_version then
    raise serialization_failure using message = 'Delivery changed; refresh before retrying';
  end if;
  if not ((delivery.status = 'assigned' and next_status = 'accepted')
    or (delivery.status = 'accepted' and next_status = 'picked_up')
    or (delivery.status = 'picked_up' and next_status = 'out_for_delivery')
    or (delivery.status = 'out_for_delivery' and next_status = 'delivered' and current_order.status = 'food_ready')) then
    raise check_violation using message = 'Invalid delivery status transition';
  end if;
  update public.delivery_assignments set status = next_status, status_version = expected_version + 1 where order_id = target_order;
  insert into desii_private.delivery_history (order_id, version, from_status, to_status, actor_uid, created_at)
    values (target_order, expected_version + 1, delivery.status, next_status, caller, changed);
  if next_status = 'delivered' then
    update public.orders set status = 'completed', status_version = current_order.status_version + 1, updated_at = changed
      where id = target_order;
    insert into public.order_status_history (order_id, version, from_status, to_status, actor_uid, actor_role, created_at)
      values (target_order, current_order.status_version + 1, current_order.status, 'completed', caller, 'delivery', changed);
    update desii_private.location_shares
      set active = false, latitude = null, longitude = null, accuracy_m = null, expires_at = changed, updated_at = changed
      where order_id = target_order and kind = 'delivery' and active;
  end if;
  return true;
end;
$$;

-- A private projection shared by reads and updates. Rechecks paid status,
-- current assignment and membership each time, including after revocation.
create function desii_private.location_actor(target_order text, location_kind public.desii_fulfillment)
returns text language sql stable security definer set search_path = ''
as $$
  select case when location_kind = 'pickup' then o.customer_uid else a.partner_uid end
  from public.orders o
  left join public.delivery_assignments a on a.order_id = o.id
  left join public.shop_members m on m.shop_id = o.shop_id and m.uid = a.partner_uid
    and m.active and m.role = 'delivery'
  where o.id = target_order and o.payment_status = 'paid' and o.fulfillment = location_kind and (
    (location_kind = 'pickup' and o.status in ('placed','accepted','preparing','packed','food_ready')
      and coalesce(o.pickup_status, 'awaiting_collection') = 'awaiting_collection')
    or (location_kind = 'delivery' and m.uid is not null and a.status in ('picked_up','out_for_delivery')
      and o.status = 'food_ready')
  );
$$;

create function public.desii_share_location(
  target_order text, location_kind public.desii_fulfillment, operation text,
  consent boolean default null, latitude_value double precision default null,
  longitude_value double precision default null, accuracy_value double precision default null
) returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  current_order public.orders%rowtype;
  current_share desii_private.location_shares%rowtype;
  caller text := desii_private.firebase_uid();
  changed timestamptz := statement_timestamp();
begin
  select * into current_order from public.orders where id = target_order for update;
  if not found or caller is null then raise insufficient_privilege; end if;
  select * into current_share from desii_private.location_shares where order_id = target_order and kind = location_kind;
  if operation = 'stop' then
    if current_share.owner_uid is distinct from caller then raise insufficient_privilege; end if;
    update desii_private.location_shares
      set active = false, latitude = null, longitude = null, accuracy_m = null, expires_at = changed, updated_at = changed
      where order_id = target_order and kind = location_kind;
    return false;
  end if;
  if desii_private.location_actor(target_order, location_kind) is distinct from caller then
    raise insufficient_privilege using message = 'No active location assignment';
  end if;
  if operation = 'start' and consent is true then
    if coalesce(current_share.active, false) and current_share.expires_at > changed then
      raise check_violation using message = 'Location sharing already active';
    end if;
    insert into desii_private.location_shares (order_id, shop_id, kind, owner_uid, active, consent_at, updated_at, expires_at)
    values (target_order, current_order.shop_id, location_kind, caller, true, changed, changed, changed + interval '90 seconds')
    on conflict (order_id, kind) do update set owner_uid = excluded.owner_uid, active = true,
      consent_at = excluded.consent_at, updated_at = excluded.updated_at, expires_at = excluded.expires_at,
      latitude = null, longitude = null, accuracy_m = null;
    return true;
  end if;
  if operation = 'update'
    and latitude_value between -90 and 90 and longitude_value between -180 and 180 and accuracy_value between 0 and 5000 then
    if current_share.owner_uid is distinct from caller or not coalesce(current_share.active, false) or current_share.expires_at <= changed then
      raise insufficient_privilege using message = 'Location sharing is inactive or expired';
    end if;
    update desii_private.location_shares
      set latitude = latitude_value, longitude = longitude_value, accuracy_m = accuracy_value,
          updated_at = changed, expires_at = changed + interval '90 seconds'
      where order_id = target_order and kind = location_kind;
    return true;
  end if;
  raise invalid_parameter_value using message = 'Explicit consent or valid coordinates are required';
end;
$$;

create function public.desii_read_location(target_order text, location_kind public.desii_fulfillment)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('latitude', s.latitude, 'longitude', s.longitude, 'accuracyM', s.accuracy_m,
    'updatedAt', s.updated_at, 'expiresAt', s.expires_at,
    'stale', s.updated_at <= statement_timestamp() - interval '45 seconds')
  from desii_private.location_shares s join public.orders o on o.id = s.order_id
  where s.order_id = target_order and s.kind = location_kind and s.active and s.latitude is not null
    and s.expires_at > statement_timestamp()
    and s.owner_uid = desii_private.location_actor(target_order, location_kind)
    and ((select desii_private.firebase_uid()) in (s.owner_uid, o.customer_uid)
      or desii_private.is_shop_member(o.shop_id, 'owner'));
$$;

revoke all on function desii_private.location_actor(text, public.desii_fulfillment) from public, anon, authenticated;
revoke all on function
  public.desii_advance_order(text, integer, public.desii_order_status),
  public.desii_assign_delivery(text, text, integer),
  public.desii_advance_delivery(text, integer, public.desii_delivery_status),
  public.desii_share_location(text, public.desii_fulfillment, text, boolean, double precision, double precision, double precision),
  public.desii_read_location(text, public.desii_fulfillment)
  from public, anon, authenticated;
grant execute on function
  public.desii_advance_order(text, integer, public.desii_order_status),
  public.desii_assign_delivery(text, text, integer),
  public.desii_advance_delivery(text, integer, public.desii_delivery_status),
  public.desii_share_location(text, public.desii_fulfillment, text, boolean, double precision, double precision, double precision),
  public.desii_read_location(text, public.desii_fulfillment)
  to authenticated;

commit;
