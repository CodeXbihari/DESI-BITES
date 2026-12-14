/**
 * Phone/PIN Firebase custom-token sign-in is retired. Staff authenticate with
 * Supabase email OTP and are authorized by the server-side shop membership.
 */
export async function manageDeliveryPin(): Promise<never> {
  throw new Error('Delivery access is managed through the owner membership workflow; PIN-based Firebase sign-in is disabled.');
}

export async function signInDeliveryWithPin(): Promise<never> {
  throw new Error('Sign in with your verified email using Supabase OTP. Delivery access must already be granted by the shop owner.');
}

export async function signInOwnerWithPin(): Promise<never> {
  throw new Error('Sign in with your verified email using Supabase OTP. Owner access must already be granted by the project administrator.');
}
