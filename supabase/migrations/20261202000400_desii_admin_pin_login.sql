begin;

create table desii_private.admin_pin_login_attempts (
  phone_number text primary key check (phone_number ~ '^\+91[6-9][0-9]{9}$'),
  failed_attempts integer not null default 0 check (failed_attempts between 0 and 20),
  window_started timestamptz not null default now(),
  locked_until timestamptz
);
alter table desii_private.admin_pin_login_attempts enable row level security;
revoke all on desii_private.admin_pin_login_attempts from public, anon, authenticated;

commit;
