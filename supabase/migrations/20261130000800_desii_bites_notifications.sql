begin;

create function public.desii_notification_manage(body jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  caller text := desii_private.firebase_uid();
  operation text := body->>'op';
  device_token text := body->>'token';
  device_platform text := body->>'platform';
  prefs jsonb := body->'preferences';
begin
  if caller is null then raise insufficient_privilege; end if;
  if operation = 'getPreferences' then
    return jsonb_build_object('preferences', coalesce(
      (select settings from desii_private.notification_preferences where uid = caller),
      '{"customerOrderUpdates":false,"staffDeliveryAssignments":false}'::jsonb));
  end if;
  insert into public.accounts(uid) values (caller) on conflict (uid) do nothing;
  perform 1 from public.accounts where uid = caller for update;
  if operation = 'register' and device_platform in ('android','ios','web')
    and char_length(device_token) between 16 and 4096
    and device_token ~ '^[A-Za-z0-9:_-]+$' then
    if not exists(select 1 from desii_private.notification_tokens where token = device_token and uid = caller)
      and (select count(*) from desii_private.notification_tokens where uid = caller) >= 20 then
      raise sqlstate '54000' using message = 'Too many registered devices';
    end if;
    insert into desii_private.notification_tokens(id,uid,token,platform,updated_at)
      values(encode(sha256(convert_to(device_token,'UTF8')),'hex'),caller,device_token,device_platform,statement_timestamp())
      on conflict (token) do update set platform = excluded.platform, updated_at = excluded.updated_at
      where notification_tokens.uid = caller;
    if not found then raise insufficient_privilege using message = 'Device token belongs to another account'; end if;
    return jsonb_build_object('registered',true);
  end if;
  if operation = 'unregister' and char_length(device_token) between 16 and 4096 then
    delete from desii_private.notification_tokens where uid = caller and token = device_token;
    return jsonb_build_object('registered',false);
  end if;
  if operation = 'preferences' and jsonb_typeof(prefs) = 'object'
    and prefs - 'customerOrderUpdates' - 'staffDeliveryAssignments' = '{}'::jsonb
    and jsonb_typeof(prefs->'customerOrderUpdates') = 'boolean'
    and jsonb_typeof(prefs->'staffDeliveryAssignments') = 'boolean' then
    insert into desii_private.notification_preferences(uid,settings,updated_at)
      values(caller,prefs,statement_timestamp())
      on conflict (uid) do update set settings=excluded.settings,updated_at=excluded.updated_at;
    return jsonb_build_object('preferences',prefs);
  end if;
  raise invalid_parameter_value using message = 'Invalid notification request';
end;
$$;
revoke all on function public.desii_notification_manage(jsonb) from public,anon,authenticated;
grant execute on function public.desii_notification_manage(jsonb) to authenticated;

create function desii_private.queue_notification(target_order text, recipient text, audience text, event_type text, event_version text)
returns void language sql security definer set search_path = ''
as $$
  insert into desii_private.notification_outbox(id,order_id,recipient_uid,payload,created_at,expires_at)
  values(encode(sha256(convert_to(target_order||':'||recipient||':'||audience||':'||event_type||':'||event_version,'UTF8')),'hex'),
    target_order,recipient,jsonb_build_object('audience',audience,'eventType',event_type),statement_timestamp(),statement_timestamp()+interval '2 days')
  on conflict do nothing;
$$;

create function desii_private.queue_order_notifications() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  event_type text;
  customer text;
begin
  if tg_table_name = 'orders' then
    if old.status is not distinct from new.status then return new; end if;
    event_type := case new.status when 'accepted' then 'order_accepted' when 'rejected' then 'order_rejected'
      when 'preparing' then 'order_preparing' when 'packed' then 'order_progress'
      when 'food_ready' then (case when new.fulfillment = 'pickup' then 'ready_for_pickup' else 'delivery_progress' end)
      when 'completed' then 'order_completed' when 'cancelled' then 'order_cancelled' end;
    if event_type is not null then
      perform desii_private.queue_notification(new.id,new.customer_uid,'customer',event_type,'status-'||new.status_version);
    end if;
  else
    select customer_uid into customer from public.orders where id = new.order_id;
    if tg_op = 'INSERT' or old.partner_uid is distinct from new.partner_uid or (new.status = 'assigned' and old.status <> 'assigned') then
      perform desii_private.queue_notification(new.order_id,new.partner_uid,'staff','delivery_assigned','assignment-'||new.status_version);
      perform desii_private.queue_notification(new.order_id,customer,'customer','delivery_assigned','assignment-'||new.status_version);
    elsif new.status in ('accepted','picked_up','out_for_delivery') and new.status is distinct from old.status then
      perform desii_private.queue_notification(new.order_id,customer,'customer','delivery_progress','delivery-'||new.status_version);
    end if;
  end if;
  return new;
end;
$$;

create trigger enqueue_order_notification after update of status on public.orders
for each row execute function desii_private.queue_order_notifications();
create trigger enqueue_delivery_notification after insert or update on public.delivery_assignments
for each row execute function desii_private.queue_order_notifications();
revoke all on function desii_private.queue_notification(text,text,text,text,text),
  desii_private.queue_order_notifications() from public,anon,authenticated;

commit;
