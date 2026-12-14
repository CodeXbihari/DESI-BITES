/** A completed negative membership lookup is the only failure that means
 * "customer, not delivery." Downstream API failures must stay fail-closed. */
export function isDefinitiveNonDeliveryMembership(error: unknown, accessVerified: boolean): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return !accessVerified && code === 'functions/permission-denied';
}
