alter table desii_private.auth_otp_challenges
  drop constraint auth_otp_challenges_widget_request_id_check,
  add constraint auth_otp_challenges_widget_request_id_check
  check (
    char_length(widget_request_id) between 1 and 256
    and widget_request_id ~ '^[A-Za-z0-9_-]+$'
  );
