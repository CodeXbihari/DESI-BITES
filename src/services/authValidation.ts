export const OTP_LENGTH = 6;
export const RESEND_COOLDOWN_MS = 30_000;

export function normalizeIndianPhone(value: string): string {
  const compact = value.replace(/[\s()-]/g, '');
  const national = compact.startsWith('+91') ? compact.slice(3) : compact;
  if (!/^[6-9]\d{9}$/.test(national)) {
    throw new Error('Enter a valid 10-digit Indian mobile number starting with 6, 7, 8 or 9.');
  }
  return `+91${national}`;
}

export function normalizeEmail(value:string):string {
  const email=value.trim().toLowerCase();
  if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new Error('Enter a valid email address.');
  return email;
}

export function validateOtp(code: string): void {
  if (!/^\d{6}$/.test(code)) throw new Error('Enter the complete six-digit verification code.');
}

export function authErrorMessage(error: unknown): string {
  const code = (error as { code?: string })?.code;
  const messages: Record<string, string> = {
    over_email_send_rate_limit: 'Too many codes were requested. Wait before trying again.',
    over_request_rate_limit: 'Too many sign-in attempts. Wait before trying again.',
    otp_expired: 'This code has expired. Request a new OTP.',
    invalid_credentials: 'That code is incorrect or expired. Check it and try again.',
    email_address_not_authorized: 'Supabase is not authorized to send email to this address. Configure a verified email sender or allow this address in the project settings.',
    email_provider_disabled: 'Email sign-in is disabled in Supabase Auth. Enable the email provider in the project settings.',
    otp_disabled: 'No email account is registered for this address. For a new customer, choose “Create an account” first. Shop staff must use an owner-provisioned account.',
    user_banned: 'This account is disabled. Contact support.',
    validation_failed: 'Check the email address and verification code, then try again.',
  };
  if (code) return messages[code] ?? 'Authentication failed. Please try again.';
  const message = error instanceof Error ? error.message : '';
  if (/network|fetch/i.test(message)) return 'Check your internet connection and try again.';
  return message || 'Authentication failed. Please try again.';
}
