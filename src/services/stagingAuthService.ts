// Backwards-compatible module path; all environments now authenticate through
// Supabase Auth email OTP.
export { observeAuth, requestCustomerEmailOtp, signOutUser, saveDisplayName } from './authService';
