// Web and native builds share the same Supabase Auth email OTP/session flow.
export { observeAuth, requestCustomerEmailOtp, signOutUser, saveDisplayName } from './authService.ts';
