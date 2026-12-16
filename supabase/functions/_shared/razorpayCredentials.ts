const RAZORPAY_PROJECT_KEY_PREFIX: Record<string, string> = {
  'https://cxqulxxpaorglpwowaoq.supabase.co': 'rzp_live_',
  'https://wfjsjsmbesykvvbcsqft.supabase.co': 'rzp_test_',
};

export function razorpayKeyMatchesProject(projectUrl: string | undefined, keyId: string | undefined): boolean {
  const expectedPrefix = projectUrl ? RAZORPAY_PROJECT_KEY_PREFIX[projectUrl] : undefined;
  return Boolean(expectedPrefix && keyId?.startsWith(expectedPrefix));
}
