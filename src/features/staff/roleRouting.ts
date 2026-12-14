export type ProtectedAppRoute = 'initializing' | 'verifying' | 'customer' | 'owner' | 'delivery' | 'denied';

/** Route only from a mapped authenticated identity and completed server checks.
 * Existing policy gives active delivery membership precedence over owner UI. */
export function resolveProtectedAppRoute(input: {
  initializing: boolean; uid: string | null; identityVerified: boolean;
  staffPending: boolean; staffUid?: string; staffVerified: boolean;
  ownerPending?: boolean; ownerUid?: string; ownerVerified: boolean; verificationFailed: boolean;
}): ProtectedAppRoute {
  if (input.initializing) return 'initializing';
  if (!input.uid || !input.identityVerified) return 'denied';
  if (input.verificationFailed) return 'denied';
  if (input.staffPending || input.ownerPending) return 'verifying';
  if (input.staffVerified && input.staffUid === input.uid) return 'delivery';
  if (input.ownerVerified && input.ownerUid === input.uid) return 'owner';
  // The provider has verified the Supabase subject-to-app-UID mapping; a
  // completed negative staff lookup is the existing customer route policy.
  return 'customer';
}
