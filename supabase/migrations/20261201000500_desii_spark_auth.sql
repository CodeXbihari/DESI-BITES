begin;

create table desii_private.auth_otp_challenges (
  phone_digest text primary key check (phone_digest ~ '^[0-9a-f]{64}$'),
  challenge_id uuid not null unique,
  audience text not null check (audience in ('customer', 'staff')),
  allow_signup boolean not null,
  expires_at timestamptz not null,
  pending boolean not null default false,
  verify_attempts integer not null default 0 check (verify_attempts between 0 and 5),
  resend_attempts integer not null default 0 check (resend_attempts between 0 and 2),
  send_window timestamptz not null,
  send_attempts integer not null check (send_attempts between 1 and 5),
  next_send_at timestamptz not null,
  lease uuid not null,
  lease_until timestamptz not null
);
create index auth_otp_challenges_cleanup on desii_private.auth_otp_challenges (send_window);
create table desii_private.auth_sms_budget (
  id boolean primary key default true check (id),
  window_started timestamptz not null,
  requests integer not null check (requests between 1 and 60)
);
alter table desii_private.auth_otp_challenges enable row level security;
alter table desii_private.auth_sms_budget enable row level security;
revoke all on desii_private.auth_otp_challenges, desii_private.auth_sms_budget from public, anon, authenticated;

commit;
