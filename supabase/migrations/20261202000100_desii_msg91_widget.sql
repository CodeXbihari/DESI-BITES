alter table desii_private.auth_otp_challenges
  add column widget_request_id text
  check (widget_request_id ~ '^[A-Za-z0-9_-]{1,256}$');
