/** Minimal structured operational logging. Never pass tokens, addresses, phone
 * numbers, request bodies, provider signatures, or arbitrary error messages. */
export function logOperationalFailure(event: string, error: unknown): void {
  const errorCode = error && typeof error === 'object' && 'code' in error
    && typeof (error as { code?: unknown }).code === 'string'
    ? (error as { code: string }).code.slice(0, 64)
    : 'internal';
  console.error(JSON.stringify({ severity: 'ERROR', event, errorCode }));
}
