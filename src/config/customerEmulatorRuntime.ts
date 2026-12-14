/**
 * The local customer emulator is available in Web development previews and in
 * the isolated Stage 1 Android app. A .env flag by itself must never redirect
 * an ordinary Android app's Firebase Auth SDK to emulator sign-in behavior.
 */
export function isCustomerEmulatorRuntimeAllowed(
  platform: string,
  enabled: boolean,
  nativeStage1Ready = false,
): boolean {
  if (!enabled) return false;
  if (platform === 'web') return true;
  return platform === 'android' && nativeStage1Ready;
}

export interface EmulatorAuthEndpoint {
  host?: string;
  port?: number | null;
}

export function createCustomerEmulatorAppVerifier(
  enabled: boolean,
  endpoint: EmulatorAuthEndpoint | null | undefined,
  expected: { host: string; authPort: number },
) {
  if (!enabled || endpoint?.host !== expected.host || endpoint.port !== expected.authPort) return null;
  return Object.freeze({
    type: 'recaptcha' as const,
    verify: async () => 'desii-local-auth-emulator-test-token',
    // Firebase Auth's web implementation invokes this internal hook after
    // both successful and failed phone verification attempts.
    _reset: () => {},
  });
}
