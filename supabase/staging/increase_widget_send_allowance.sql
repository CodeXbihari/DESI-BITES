-- Apply explicitly only to wfjsjsmbesykvvbcsqft. Never use a blanket db push.
-- Preserve counters and all OTP verification/resend limits.
begin;
alter table desii_private.auth_otp_challenges
  drop constraint auth_otp_challenges_send_attempts_check,
  add constraint auth_otp_challenges_send_attempts_check
    check (send_attempts between 1 and 10);
commit;
