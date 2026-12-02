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
import { isSupabasePreviewEnabled } from '../backend/supabase/client';
import { createSupabaseCustomerBackend } from './supabaseCustomerBackend';

export type { CustomerBackend } from './customerBackend';

// The Stage 1 Android app uses its isolated suite. Regular builds use the
// registered production Firebase app and the signed-in user's session.
export async function loadCustomerBackend(uid: string): Promise<CustomerBackend> {
  const { NativeModules } = require('react-native') as typeof import('react-native');
  const stage1 = NativeModules.DesiiStage1Runtime != null;
  const auth = getAuth();
  if (!stage1 && isSupabasePreviewEnabled()) {
    requireProductionProject(getApp().options.projectId);
    if (auth.emulatorConfig) throw new Error('Supabase cannot use Firebase emulator tokens.');
    return createSupabaseCustomerBackend(uid, () => auth.currentUser, requireProductionShopId());
  }
  const repository = stage1
    ? await bootstrapNativeStage1()
    : buildRepositories(androidStorePort(getAuth(), getFirestore()), 'production');
  if (!stage1) requireProductionProject(getApp().options.projectId);
  const readiness = stage1 ? requireRuntimeReadiness() : undefined;
  const getUid = () => auth.currentUser?.uid ?? null;
  if (getUid() !== uid || stage1 && repository.kind !== 'emulator' || !stage1 && repository.kind !== 'production') {
    throw new Error('A matching authenticated Firebase customer session is required.');
  }
  const shopId = stage1 ? DEMO_SHOP_ID : requireProductionShopId();
  const newKey = (quoteId: string) => {
    // Firestore generates a unique 20-character quote ID on the server.
    // The server scopes the resulting replay key to the authenticated UID.
    if (!/^[A-Za-z0-9]{20}$/.test(quoteId)) throw new Error('Invalid checkout quote ID.');
    return `native_order_${quoteId}`;
  };
  return {
    repository,
    account: { repository, getUid },
    orders: createCustomerOrderApi(uid, getUid, repository,
      (name, data) => {
        if (name === 'confirmCustomerCodOrder') throw new Error('Cash on delivery is unavailable for the Firebase backend.');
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
