import { getAuth } from '@react-native-firebase/auth';
import { bootstrapNativeStage1 } from '../backend/nativeStage1Bootstrap';
import { requireNativeStage1 } from '../config/nativeStage1';
import { createCustomerOrderApi } from './customerOrders';
import type { CustomerBackend } from './customerBackend';
import { invokeNativeCallable } from '../features/staff/nativeCallable';

export type { CustomerBackend } from './customerBackend';

/**
 * Customer persistence for the isolated Stage 1 Android app only. Its native
 * bootstrap pins Firebase Auth/Firestore/Functions to the named local suite;
 * there is intentionally no production endpoint or project fallback.
 */
export async function loadCustomerBackend(uid: string): Promise<CustomerBackend> {
  const repository = await bootstrapNativeStage1();
  const auth = getAuth();
  const readiness = requireRuntimeReadiness();
  const getUid = () => auth.currentUser?.uid ?? null;
  if (getUid() !== uid || repository.kind !== 'emulator') {
    throw new Error('A matching Stage 1 Firebase Emulator customer session is required.');
  }
  const newKey = () => {
    if (!globalThis.crypto?.getRandomValues) throw new Error('Secure submission keys are unavailable.');
    return [...globalThis.crypto.getRandomValues(new Uint8Array(16))]
      .map(value => value.toString(16).padStart(2, '0')).join('');
  };
  return {
    repository,
    account: { repository, getUid },
    orders: createCustomerOrderApi(uid, getUid, repository,
      (name, data) => {
        if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid customer request.');
        return invokeNativeCallable(name, data as Record<string, unknown>, () => {
        const user = auth.currentUser;
        return user ? { uid: user.uid, getIdToken: () => user.getIdToken() } : null;
        }, fetch, readiness);
      }, newKey),
  };
}

function requireRuntimeReadiness() {
  const { NativeModules } = require('react-native') as typeof import('react-native');
  return requireNativeStage1(NativeModules.DesiiStage1Runtime);
}
