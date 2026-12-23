const RAZORPAY_PROJECT_KEY_PREFIX: Record<string, string> = {
  'https://cxqulxxpaorglpwowaoq.supabase.co': 'rzp_live_',
  'https://wfjsjsmbesykvvbcsqft.supabase.co': 'rzp_test_',
};

export function razorpayKeyMatchesProject(
  projectUrl: string | undefined,
  keyId: string | undefined,
  configuredMode?: string,
): boolean {
  const expectedPrefix = projectUrl ? RAZORPAY_PROJECT_KEY_PREFIX[projectUrl] : undefined;
  if (!expectedPrefix || !keyId) return false;

  // Staging can only use sandbox credentials. Production defaults to Live;
  // Test Mode there must be an explicit server-side configuration.
  if (configuredMode === undefined) return keyId.startsWith(expectedPrefix);
  if (configuredMode !== 'live' && configuredMode !== 'test') return false;
  if (expectedPrefix === 'rzp_test_' && configuredMode !== 'test') return false;
  return keyId.startsWith(configuredMode === 'live' ? 'rzp_live_' : 'rzp_test_');
}
