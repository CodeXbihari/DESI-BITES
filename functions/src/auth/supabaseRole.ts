export function mergeSupabaseRole(existing: Record<string, unknown> = {}): Record<string, unknown> {
  if (Object.hasOwn(existing, 'role') && existing.role !== 'authenticated') {
    throw new Error('Firebase account has a conflicting role claim; preserve it and review the integration.');
  }
  return { ...existing, role: 'authenticated' };
}

export async function ensureSupabaseRole(
  auth: {
    getUser(uid: string): Promise<{ customClaims?: Record<string, unknown> }>;
    setCustomUserClaims(uid: string, claims: Record<string, unknown>): Promise<void>;
  },
  uid: string,
): Promise<void> {
  const existing = (await auth.getUser(uid)).customClaims;
  const next = mergeSupabaseRole(existing);
  if (existing?.role !== next.role) await auth.setCustomUserClaims(uid, next);
}
