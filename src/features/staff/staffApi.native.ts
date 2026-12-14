// Native and web use the same Supabase Auth session and role transport.
export { createStaffApi } from './staffApi.web';
export type { StaffAccess, StaffApi, StaffMember, StaffOrder } from './staffApi.web';
