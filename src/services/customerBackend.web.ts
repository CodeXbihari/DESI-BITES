import { httpsCallable } from 'firebase/functions';
import { createCustomerOrderApi } from './customerOrders';
import type { CustomerBackend } from './customerBackend.ts';
import { getWebAuth, getWebFunctions } from '../config/firebase.web';
import { customerEmulatorEnabled } from '../config/customerEmulator';
import { getCustomerEmulator } from '../config/customerEmulator.web';
import { createWebProductionAdapter } from '../backend/firestore/adapter.web';
import { buildRepositories } from '../backend/firestore/repositories';
import { requireProductionProject } from '../config/firebaseTarget';
import { DEMO_SHOP_ID, requireProductionShopId } from '../config/shopIds';
import { isSupabasePreviewEnabled } from '../backend/supabase/client';
import { createSupabaseCustomerBackend } from './supabaseCustomerBackend';
export type { CustomerBackend } from './customerBackend.ts';
export async function loadCustomerBackend(uid: string): Promise<CustomerBackend> {
  const emulator = customerEmulatorEnabled();
  const auth = emulator ? getCustomerEmulator().auth : getWebAuth();
  if (!emulator && isSupabasePreviewEnabled()) {
    requireProductionProject(auth.app.options.projectId);
    return createSupabaseCustomerBackend(uid, () => auth.currentUser, requireProductionShopId());
  }
  const repository = emulator ? getCustomerEmulator().repository : buildRepositories(createWebProductionAdapter(auth.app), 'production');
  if (!emulator) requireProductionProject(auth.app.options.projectId);
  const functions = getWebFunctions();
  const shopId = emulator ? DEMO_SHOP_ID : requireProductionShopId();
  const getUid = () => auth.currentUser?.uid ?? null;
  if (getUid() !== uid) throw new Error('Firebase identity differs from the customer session.');
  const newKey = () => {
    if (!globalThis.crypto?.getRandomValues) throw new Error('Secure submission keys are unavailable.');
    return [...globalThis.crypto.getRandomValues(new Uint8Array(16))].map(n => n.toString(16).padStart(2, '0')).join('');
  };
  return { repository, account: { repository, getUid }, orders: createCustomerOrderApi(uid, getUid, repository,
    async (name, input) => {
      if (name === 'confirmCustomerCodOrder') throw new Error('Cash on delivery is unavailable for the Firebase backend.');
      return (await httpsCallable(functions, name)(input)).data;
    }, newKey, shopId), shopId };
}
