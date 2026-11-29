import { getAuth } from '@react-native-firebase/auth';
import { getApp } from '@react-native-firebase/app';
import { getFirestore } from '@react-native-firebase/firestore';
import { bootstrapNativeStage1 } from '../backend/nativeStage1Bootstrap';
import { requireNativeStage1 } from '../config/nativeStage1';
import { createCustomerOrderApi } from './customerOrders';
import type { CustomerBackend } from './customerBackend';
import { invokeNativeCallable } from '../features/staff/nativeCallable';
import { androidStorePort } from '../backend/firestore/adapter';
import { buildRepositories } from '../backend/firestore/repositories';
import { requireProductionProject } from '../config/firebaseTarget';
import { DEMO_SHOP_ID, requireProductionShopId } from '../config/shopIds';

export type { CustomerBackend } from './customerBackend';

/**
 * Customer persistence for the isolated Stage 1 Android app only. Its native
 * bootstrap pins Firebase Auth/Firestore/Functions to the named local suite;
 * there is intentionally no production endpoint or project fallback.
 */
export async function loadCustomerBackend(uid: string): Promise<CustomerBackend> {
  const { NativeModules } = require('react-native') as typeof import('react-native');
  const stage1 = NativeModules.DesiiStage1Runtime != null;
  const repository = stage1
    ? await bootstrapNativeStage1()
    : buildRepositories(androidStorePort(getAuth(), getFirestore()), 'production');
  const auth = getAuth();
  if (!stage1) requireProductionProject(getApp().options.projectId);
  const readiness = stage1 ? requireRuntimeReadiness() : undefined;
  const getUid = () => auth.currentUser?.uid ?? null;
  if (getUid() !== uid || stage1 && repository.kind !== 'emulator' || !stage1 && repository.kind !== 'production') {
    throw new Error('A matching authenticated Firebase customer session is required.');
  }
  const shopId = stage1 ? DEMO_SHOP_ID : requireProductionShopId();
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
      }, newKey, shopId), shopId,
  };
}

function requireRuntimeReadiness() {
  const { NativeModules } = require('react-native') as typeof import('react-native');
  return requireNativeStage1(NativeModules.DesiiStage1Runtime);
}
