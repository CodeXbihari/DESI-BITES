export type NativeAppCheckProviders = {
  android: { provider: 'debug' | 'playIntegrity' };
  apple: { provider: 'debug' | 'appAttestWithDeviceCheckFallback' };
};

export function nativeAppCheckProviders(isDevelopment: boolean): NativeAppCheckProviders {
  return {
    android: { provider: isDevelopment ? 'debug' : 'playIntegrity' },
    apple: { provider: isDevelopment ? 'debug' : 'appAttestWithDeviceCheckFallback' },
  };
}

export function appCheckHeaders(headers: Record<string, string>, token: string | null): Record<string, string> {
  return token ? { ...headers, 'X-Firebase-AppCheck': token } : { ...headers };
}

export function webAppCheckSiteKey(value: string | undefined): string | null {
  return value?.trim() ? value.trim() : null;
}
