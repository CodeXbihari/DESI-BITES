begin;

insert into desii_private.auth_otp_challenges (
  phone_digest, challenge_id, audience, allow_signup, expires_at,
  send_window, send_attempts, next_send_at, lease, lease_until
) values (
  repeat('e', 64), '8c804f20-5a99-4984-b5a8-62d952295cb0', 'customer', false,
  now() + interval '5 minutes', now(), 1, now(),
  '97ef1898-afc3-4bf8-8aa0-877dea66f0e5', now() + interval '30 seconds'
);

update desii_private.auth_otp_challenges
set widget_request_id = repeat('w', 256), pending = true
where phone_digest = repeat('e', 64);

do $$
begin
  if not exists (
    select 1 from desii_private.auth_otp_challenges
    where phone_digest = repeat('e', 64)
      and pending and widget_request_id = repeat('w', 256)
  ) then
    raise exception 'Widget request ID was not saved';
  end if;

  begin
    update desii_private.auth_otp_challenges
    set widget_request_id = repeat('w', 257)
    where phone_digest = repeat('e', 64);
    raise exception 'Oversized widget request ID was accepted';
  exception when check_violation then null;
  end;

  begin
    update desii_private.auth_otp_challenges
    set widget_request_id = 'invalid/id'
    where phone_digest = repeat('e', 64);
    raise exception 'Invalid widget request ID was accepted';
  exception when check_violation then null;
  end;
end
$$;

rollback;
