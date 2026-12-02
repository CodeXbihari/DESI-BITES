begin;

-- COD is a per-shop option and is enabled by default for existing shops.
alter table public.shops add column cash_on_delivery_enabled boolean not null default true;

alter table public.orders
  add column payment_method text not null default 'razorpay'
    check (payment_method in ('razorpay','cash_on_delivery')),
  add column cash_collected_at timestamptz,
  add column cash_collected_by public.desii_id references public.accounts(uid),
  add constraint order_cash_collection_state check (
    (payment_method = 'razorpay' and cash_collected_at is null and cash_collected_by is null)
    or (payment_method = 'cash_on_delivery' and fulfillment = 'delivery' and (
      (payment_status = 'unpaid' and cash_collected_at is null and cash_collected_by is null)
      or (payment_status = 'paid' and cash_collected_at is not null and cash_collected_by is not null)
    ))
  );

-- A quote can be consumed once for an unpaid, delivery-only COD order. The
-- same account/key pair always returns the original receipt after a timeout.
create function public.desii_confirm_cod_order(target_quote text, submission_key text)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  caller text := desii_private.firebase_uid();
  quote desii_private.quotes%rowtype;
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
  insert into public.accounts (uid) values (caller) on conflict (uid) do nothing;
  perform 1 from public.accounts where uid = caller for update;
  select * into prior from desii_private.order_submissions where id = receipt;
  if found then
    if prior.quote_id <> target_quote then raise unique_violation using message = 'Key belongs to another quote'; end if;
    return prior.order_id;
  end if;
  select * into quote from desii_private.quotes where id = target_quote and customer_uid = caller for update;
  if not found then raise insufficient_privilege using message = 'Your checkout quote was not found'; end if;
  if quote.consumed_order_id is not null or quote.expires_at <= changed or quote.created_at > changed then
    raise check_violation using message = 'Checkout quote expired or was already used';
  end if;
  if quote.order_snapshot->>'fulfillment' <> 'delivery'
    or not exists (select 1 from public.shops s where s.id = quote.shop_id and s.cash_on_delivery_enabled)
    or exists (select 1 from desii_private.payment_intents p where p.quote_id = target_quote) then
    raise check_violation using message = 'Cash on delivery is unavailable for this quote';
  end if;
  stored := quote.order_snapshot;
  insert into public.orders (id, shop_id, customer_uid, fulfillment, status, status_version, payment_status,
    payment_method, subtotal_paise, discount_paise, delivery_fee_paise, total_paise, address_snapshot,
    estimated_pickup_at, pickup_status, created_at, updated_at)
  values (new_order, quote.shop_id, caller, 'delivery', 'placed', 1, 'unpaid', 'cash_on_delivery',
    (stored->>'subtotalPaise')::bigint, (stored->>'discountPaise')::bigint, (stored->>'deliveryFeePaise')::bigint,
    quote.amount_paise, stored->'addressSnapshot', null, null, changed, changed);
  insert into public.order_items (order_id, shop_id, position, menu_item_id, name_snapshot, image_asset_key,
    unit_price_paise, quantity, line_total_paise, menu_revision)
    select new_order, quote.shop_id, line.ordinality::smallint, line.value->>'menuItemId', line.value->>'nameSnapshot',
      line.value->>'imageAssetKey', (line.value->>'unitPricePaise')::bigint, (line.value->>'quantity')::integer,
      (line.value->>'lineTotalPaise')::bigint, (line.value->>'menuRevision')::integer
    from jsonb_array_elements(stored->'items') with ordinality line(value, ordinality);
  insert into public.order_status_history (order_id, version, to_status, actor_uid, actor_role, created_at)
    values (new_order, 1, 'placed', caller, 'customer', changed);
  update desii_private.quotes set consumed_order_id = new_order where id = target_quote;
  insert into desii_private.order_submissions (id, customer_uid, quote_id, order_id, created_at)
    values (receipt, caller, target_quote, new_order, changed);
  return new_order;
end;
$$;

-- Kitchen and dispatch may process COD orders, while unpaid Razorpay orders
-- remain blocked exactly as before.
create or replace function public.desii_advance_order(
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
  if next_status <> 'rejected' and current_order.payment_status <> 'paid'
    and current_order.payment_method <> 'cash_on_delivery' then
    raise check_violation using message = 'Verified payment required for online orders';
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

create or replace function public.desii_assign_delivery(target_order text, partner text, expected_version integer)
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
  if current_order.fulfillment <> 'delivery' or current_order.status <> 'food_ready'
    or (current_order.payment_status <> 'paid' and current_order.payment_method <> 'cash_on_delivery') then
    raise check_violation using message = 'Only ready delivery orders can be assigned';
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

create or replace function public.desii_advance_delivery(target_order text, expected_version integer, next_status public.desii_delivery_status)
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
  if not found then raise insufficient_privilege; end if;
  select * into delivery from public.delivery_assignments where order_id = target_order;
  if not found or caller is null or delivery.partner_uid <> caller
    or not desii_private.is_shop_member(current_order.shop_id, 'delivery') then
    raise insufficient_privilege using message = 'Active delivery assignment required';
  end if;
  if expected_version is null or expected_version < 1 or next_status is null then
    raise invalid_parameter_value using message = 'Supply a valid delivery version and status';
  end if;
  if current_order.fulfillment <> 'delivery'
    or (current_order.payment_status <> 'paid' and current_order.payment_method <> 'cash_on_delivery') then
    raise check_violation using message = 'Paid or cash-on-delivery order required';
  end if;
  select * into previous_event from desii_private.delivery_history
    where order_id = target_order and version = expected_version + 1;
  if found and previous_event.actor_uid = caller and previous_event.to_status = next_status then return false; end if;
  if delivery.status_version <> expected_version then
    raise serialization_failure using message = 'Delivery changed; refresh before retrying';
  end if;
  if current_order.payment_method = 'cash_on_delivery' and next_status = 'delivered' then
    raise check_violation using message = 'Cash collection must be confirmed with the COD delivery action';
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

create function public.desii_deliver_cod_order(target_order text, expected_version integer, cash_received boolean)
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
  if not found then raise insufficient_privilege; end if;
  select * into delivery from public.delivery_assignments where order_id = target_order for update;
  if not found or caller is null or delivery.partner_uid <> caller
    or not desii_private.is_shop_member(current_order.shop_id, 'delivery') then
    raise insufficient_privilege using message = 'Active delivery assignment required';
  end if;
  if expected_version is null or expected_version < 1 or cash_received is distinct from true then
    raise invalid_parameter_value using message = 'Confirm that cash was received before completing delivery';
  end if;
  select * into previous_event from desii_private.delivery_history
    where order_id = target_order and version = expected_version + 1;
  if found and previous_event.actor_uid = caller and previous_event.to_status = 'delivered' then return false; end if;
  if delivery.status_version <> expected_version then
    raise serialization_failure using message = 'Delivery changed; refresh before retrying';
  end if;
  if current_order.fulfillment <> 'delivery' or current_order.payment_method <> 'cash_on_delivery'
    or current_order.payment_status <> 'unpaid' or current_order.status <> 'food_ready'
    or delivery.status <> 'out_for_delivery' then
    raise check_violation using message = 'An active COD delivery is required';
  end if;
  update public.orders set payment_status = 'paid', cash_collected_at = changed, cash_collected_by = caller,
    status = 'completed', status_version = current_order.status_version + 1, updated_at = changed
    where id = target_order;
  update public.delivery_assignments set status = 'delivered', status_version = expected_version + 1 where order_id = target_order;
  insert into desii_private.delivery_history (order_id, version, from_status, to_status, actor_uid, created_at)
    values (target_order, expected_version + 1, delivery.status, 'delivered', caller, changed);
  insert into public.order_status_history (order_id, version, from_status, to_status, actor_uid, actor_role, created_at)
    values (target_order, current_order.status_version + 1, current_order.status, 'completed', caller, 'delivery', changed);
  update desii_private.location_shares
    set active = false, latitude = null, longitude = null, accuracy_m = null, expires_at = changed, updated_at = changed
    where order_id = target_order and kind = 'delivery' and active;
  return true;
end;
$$;

create or replace function desii_private.location_actor(target_order text, location_kind public.desii_fulfillment)
returns text language sql stable security definer set search_path = ''
as $$
  select case when location_kind = 'pickup' then o.customer_uid else a.partner_uid end
  from public.orders o
  left join public.delivery_assignments a on a.order_id = o.id
  left join public.shop_members m on m.shop_id = o.shop_id and m.uid = a.partner_uid
    and m.active and m.role = 'delivery'
  where o.id = target_order
    and (o.payment_status = 'paid' or (o.payment_method = 'cash_on_delivery' and o.payment_status = 'unpaid'))
    and o.fulfillment = location_kind and (
      (location_kind = 'pickup' and o.payment_status = 'paid' and o.status in ('placed','accepted','preparing','packed','food_ready')
        and coalesce(o.pickup_status, 'awaiting_collection') = 'awaiting_collection')
      or (location_kind = 'delivery' and m.uid is not null and a.status in ('picked_up','out_for_delivery')
        and o.status = 'food_ready')
    );
$$;

create or replace function public.desii_delivery_destinations(target_shop text) returns jsonb
language sql stable security definer set search_path=''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('orderId',a.order_id,'latitude',d.latitude,'longitude',d.longitude)),'[]'::jsonb)
  from public.delivery_assignments a
  join public.orders o on o.id=a.order_id and o.shop_id=a.shop_id
  join desii_private.quotes q on q.consumed_order_id=o.id
  join desii_private.quote_destinations d on d.quote_id=q.id
  where a.shop_id=target_shop and a.partner_uid=desii_private.firebase_uid()
    and desii_private.is_shop_member(target_shop,'delivery')
    and a.status in ('picked_up','out_for_delivery')
    and (o.payment_status='paid' or (o.payment_method='cash_on_delivery' and o.payment_status='unpaid'))
    and o.status not in ('cancelled','completed','rejected');
$$;

-- Preserve the existing notification flows and distinguish COD from payments
-- captured online. Cash collection is notified only after the server records it.
create or replace function desii_private.queue_owner_notification() returns trigger
language plpgsql security definer set search_path=''
as $$
begin
  if new.status='placed' and new.payment_status='paid' then
    perform desii_private.queue_notification(new.id,m.uid,'owner','new_paid_order','placed')
      from public.shop_members m join desii_private.notification_preferences p on m.uid=p.uid
      where m.shop_id=new.shop_id and m.role='owner' and m.active and p.settings->>'ownerNewOrders'='true';
  elsif new.status='placed' and new.payment_method='cash_on_delivery' and new.payment_status='unpaid' then
    perform desii_private.queue_notification(new.id,m.uid,'owner','new_cod_order','placed')
      from public.shop_members m join desii_private.notification_preferences p on m.uid=p.uid
      where m.shop_id=new.shop_id and m.role='owner' and m.active and p.settings->>'ownerNewOrders'='true';
  end if;
  return new;
end;
$$;

create or replace function desii_private.queue_order_notifications() returns trigger
language plpgsql security definer set search_path=''
as $$
declare event_type text; event_version text; current_order public.orders%rowtype; assigned_to text;
begin
  if tg_table_name='orders' then
    if tg_op='INSERT' then
      if new.status='placed' and exists (
        select 1 from desii_private.notification_preferences
        where uid=new.customer_uid and settings->>'customerOrderUpdates'='true'
      ) then
        event_type := case when new.payment_method='cash_on_delivery' and new.payment_status='unpaid'
          then 'cod_order_placed' when new.payment_status='paid' then 'paid_order_placed' else null end;
        if event_type is not null then
          perform desii_private.queue_notification(new.id,new.customer_uid,'customer',event_type,'placed');
        end if;
      end if;
      return new;
    end if;
    if old.status is not distinct from new.status then return new; end if;
    event_version := 'status-'||new.status_version;
    event_type := case new.status when 'accepted' then 'order_accepted' when 'rejected' then 'order_rejected'
      when 'preparing' then 'order_preparing' when 'packed' then 'order_progress'
      when 'food_ready' then 'ready_for_pickup' when 'completed' then 'order_completed'
      when 'cancelled' then 'order_cancelled' end;
    if event_type is null then return new; end if;
    perform desii_private.queue_notification(new.id,new.customer_uid,'customer',event_type,event_version);
    if new.status in ('rejected','cancelled') or (new.status='completed' and new.fulfillment='delivery') then
      perform desii_private.notify_shop_owners(new.id,new.shop_id,event_type,event_version);
    end if;
    if new.status='food_ready' and new.fulfillment='delivery' then
      select partner_uid into assigned_to from public.delivery_assignments where order_id=new.id and status in ('assigned','accepted');
      if assigned_to is not null then perform desii_private.queue_notification(new.id,assigned_to,'staff','ready_for_pickup',event_version); end if;
    end if;
  else
    select * into current_order from public.orders where id=new.order_id;
    event_version := 'assignment-'||new.status_version;
    if tg_op='INSERT' or old.partner_uid is distinct from new.partner_uid or (new.status='assigned' and old.status<>'assigned') then
      event_type := case when tg_op='INSERT' then 'delivery_assigned' else 'delivery_assignment_updated' end;
      perform desii_private.queue_notification(new.order_id,new.partner_uid,'staff',
        case when tg_op='INSERT' and current_order.status='food_ready' then 'delivery_ready_assignment' else event_type end,event_version);
      perform desii_private.queue_notification(new.order_id,current_order.customer_uid,'customer','delivery_assigned',event_version);
      perform desii_private.notify_shop_owners(new.order_id,new.shop_id,event_type,event_version);
    elsif new.status is distinct from old.status then
      case new.status
        when 'picked_up' then perform desii_private.queue_notification(new.order_id,current_order.customer_uid,'customer','delivery_picked_up',event_version);
        when 'out_for_delivery' then perform desii_private.queue_notification(new.order_id,current_order.customer_uid,'customer','delivery_progress',event_version);
        when 'cancelled' then perform desii_private.queue_notification(new.order_id,new.partner_uid,'staff','order_cancelled',event_version);
        else null;
      end case;
    end if;
  end if;
  return new;
end;
$$;

create function desii_private.queue_cash_collection_notification() returns trigger
language plpgsql security definer set search_path=''
as $$
begin
  if old.payment_method='cash_on_delivery' and old.payment_status='unpaid'
    and new.payment_status='paid' and new.cash_collected_at is not null then
    perform desii_private.queue_notification(new.id,new.customer_uid,'customer','cash_collected','cash-collected');
    perform desii_private.notify_shop_owners(new.id,new.shop_id,'cash_collected','cash-collected');
  end if;
  return new;
end;
$$;
create trigger enqueue_cod_cash_collection after update of payment_status on public.orders
for each row execute function desii_private.queue_cash_collection_notification();

create or replace function desii_private.queue_delivery_arrival() returns trigger
language plpgsql security definer set search_path=''
as $$
declare destination record;
begin
  if new.kind<>'delivery' or not new.active or new.latitude is null or new.accuracy_m>50 then return new; end if;
  select o.customer_uid,d.latitude,d.longitude into destination
  from public.orders o join public.delivery_assignments a on a.order_id=o.id
  join desii_private.quotes q on q.consumed_order_id=o.id
  join desii_private.quote_destinations d on d.quote_id=q.id
  join public.shop_members m on m.shop_id=o.shop_id and m.uid=a.partner_uid
  where o.id=new.order_id
    and (o.payment_status='paid' or (o.payment_method='cash_on_delivery' and o.payment_status='unpaid'))
    and a.partner_uid=new.owner_uid and a.status='out_for_delivery' and m.active and m.role='delivery'
    and not exists(select 1 from desii_private.notification_outbox where order_id=o.id and payload->>'eventType'='delivery_arriving');
  if found and 12742000 * asin(sqrt(least(1,
    power(sin(radians(destination.latitude-new.latitude)/2),2)
    + cos(radians(new.latitude))*cos(radians(destination.latitude))*power(sin(radians(destination.longitude-new.longitude)/2),2)
  ))) <= 250 then
    perform desii_private.queue_notification(new.order_id,destination.customer_uid,'customer','delivery_arriving','near-destination');
  end if;
  return new;
end;
$$;

revoke all on function public.desii_confirm_cod_order(text,text), public.desii_deliver_cod_order(text,integer,boolean)
  from public,anon,authenticated;
grant execute on function public.desii_confirm_cod_order(text,text), public.desii_deliver_cod_order(text,integer,boolean)
  to authenticated;

commit;
