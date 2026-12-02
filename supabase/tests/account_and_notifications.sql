begin;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"iss":"https://securetoken.google.com/desi-bytes-dbc89","aud":"desi-bytes-dbc89","sub":"qa-integration"}', true);
do $$
begin
  if public.desii_session_uid() is distinct from 'qa-integration' then raise exception 'Firebase subject missing'; end if;
  perform public.desii_save_address('home','Home','Fixture','Fixture','Fixture','800001','');
  perform public.desii_save_profile('','home');
  if not exists(select 1 from public.customer_profiles where uid='qa-integration' and default_address_id='home') then
    raise exception 'Profile could not use its saved address';
  end if;
  if (public.desii_notification_manage('{"op":"getPreferences"}')->'preferences'->>'customerOrderUpdates')::boolean then
    raise exception 'Notification was opted in by default';
  end if;
  perform public.desii_notification_manage('{"op":"register","token":"qa-device-token-1234","platform":"android"}');
  perform public.desii_notification_manage('{"op":"preferences","preferences":{"customerOrderUpdates":true,"staffDeliveryAssignments":false}}');
  if not (public.desii_notification_manage('{"op":"getPreferences"}')->'preferences'->>'customerOrderUpdates')::boolean then
    raise exception 'Notification preference did not persist';
  end if;
  begin
    perform public.desii_order_counts('desi-bites-cafe','all');
    raise exception 'Customer got an owner aggregate';
  exception when insufficient_privilege then null;
  end;
end;
$$;
select set_config('request.jwt.claims',
  '{"iss":"https://securetoken.google.com/desi-bytes-dbc89","aud":"desi-bytes-dbc89","sub":"qa-unrelated"}', true);
do $$
begin
  begin
    perform public.desii_notification_manage('{"op":"register","token":"qa-device-token-1234","platform":"android"}');
    raise exception 'Device registration moved to a different account';
  exception when insufficient_privilege then null;
  end;
  if exists(select 1 from public.customer_profiles where uid='qa-integration') then raise exception 'Private profile leaked'; end if;
end;
$$;
rollback;
