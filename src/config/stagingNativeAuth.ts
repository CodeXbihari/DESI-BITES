import { requireNativeStage1 } from './nativeStage1.ts';
import { requireSupabaseEnvironment } from './supabaseEnvironment.ts';

export function requireStagingAuthRuntime(platform: string, nativeRuntime: unknown,
  customerEmulatorRequested: boolean, endpoint: unknown, key: unknown) {
  if(customerEmulatorRequested)throw new Error('Staging authentication cannot use the customer emulator.');
  requireSupabaseEnvironment('staging',endpoint,key);
  if(platform==='android') {
    // The approved test APK retains its existing separate package identity.
    // Production com.desi.app cannot opt into staging through Metro alone.
    requireNativeStage1(nativeRuntime);
  }else if(platform!=='web')throw new Error('This staging platform has not been approved for device testing.');
}
