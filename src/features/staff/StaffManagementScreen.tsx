import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { AdminEntity, AdminOrder } from '../admin/adminBackend.web';
import { AdminButton, AdminEmptyState, AdminPanel } from '../admin/components/AdminUI';
import { homeTheme as theme } from '../../theme/homeTheme';
import { StaffField, StaffNotice } from './StaffUI';
import type { StaffMember, createStaffApi } from './staffApi.web';
import { isSupabasePreviewEnabled } from '../../config/supabasePreview';

type Api = ReturnType<typeof createStaffApi>;
export function StaffManagementScreen({ api, members, orders, onRefresh }: {
  api: Api; members: StaffMember[]; orders: AdminEntity<AdminOrder>[]; onRefresh: () => void;
}) {
  const [phoneNumber, setPhoneNumber] = useState('');
  const [pin, setPin] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  async function add() {
    if (busy) return; setBusy(true); setMessage(''); setFailed(false);
    try {
      if (!api.upsertByPhone) throw new Error('Phone and PIN delivery setup is unavailable in this build.');
      await api.upsertByPhone(`+91${phoneNumber}`, pin, name.trim());
      setPhoneNumber(''); setPin(''); setName(''); setMessage('Delivery agent added. Share the phone number and PIN with the agent privately.'); onRefresh();
    }
    catch (error) { setFailed(true); setMessage(error instanceof Error ? error.message : 'Staff account could not be saved.'); }
    finally { setBusy(false); }
  }
  async function run(action: () => Promise<unknown>, success: string) {
    if (busy) return; setBusy(true); setMessage(''); setFailed(false);
    try { await action(); setMessage(success); onRefresh(); }
    catch (error) { setFailed(true); setMessage(error instanceof Error ? error.message : 'Staff action failed.'); }
    finally { setBusy(false); }
  }
  const eligible = orders.filter(item => {
    const { delivery, fulfillment, status, payment } = item.data;
    return fulfillment === 'delivery' && status === 'food_ready' && (!isSupabasePreviewEnabled() || payment.status === 'paid' || payment.method === 'cash_on_delivery')
      && (!delivery || (['assigned', 'accepted'].includes(delivery.status)
        && !members.some(member => member.uid === delivery.partnerUid && member.data.active)));
  });
  return <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
    <Text style={styles.title}>Staff and delivery</Text>
    <Text style={styles.note}>Create a unique six-digit PIN for each delivery agent and share it privately. PINs are stored as salted hashes.</Text>
    {message ? <StaffNotice message={message} error={failed} /> : null}
    <AdminPanel><Text style={styles.heading}>Grant delivery access</Text>
      <StaffField label="Agent phone number" value={phoneNumber} onChangeText={value => setPhoneNumber(value.replace(/\D/g, '').slice(-10))} keyboardType="phone-pad" maxLength={10} editable={!busy} />
      <StaffField label="Unique six-digit PIN" value={pin} onChangeText={value => setPin(value.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" secureTextEntry maxLength={6} editable={!busy} />
      <StaffField label="Staff name" value={name} onChangeText={setName} maxLength={80} editable={!busy} />
      <AdminButton label={busy ? 'Saving…' : 'Add delivery agent'} disabled={busy || phoneNumber.length !== 10 || pin.length !== 6 || name.trim().length < 2} onPress={() => void add()} tone="primary" />
    </AdminPanel>
    <Text style={styles.heading}>Delivery team</Text>
    {members.length ? members.map(member => <AdminPanel key={member.uid}>
      <View style={styles.row}><View style={styles.memberCopy}><Text style={styles.heading}>{member.data.displayName}</Text><Text style={styles.note}>{member.data.phoneNumber} · {member.data.active ? 'Active' : 'Inactive'}</Text><Text selectable numberOfLines={1} ellipsizeMode="middle" style={styles.uid}>UID {member.uid}</Text></View>
        <AdminButton compact label={member.data.active ? 'Deactivate' : 'Activate'} disabled={busy} onPress={() => void run(() => api.setActive(member.uid, !member.data.active), member.data.active ? 'Staff access revoked.' : 'Staff access restored.')} />
        <AdminButton compact label="Remove" disabled={busy} onPress={() => void run(() => {
          if (!api.removeByPhone || !member.data.phoneNumber) throw new Error('Delivery agent credentials are unavailable for removal.');
          return api.removeByPhone(member.data.phoneNumber);
        }, 'Delivery staff and PIN login removed.')} />
      </View>
    </AdminPanel>) : <AdminPanel><AdminEmptyState title="No delivery staff yet" detail="Add a delivery agent with their phone number and a unique six-digit PIN." /></AdminPanel>}
    <Text style={styles.heading}>Ready delivery orders</Text>
    {eligible.length ? eligible.map(item => <AdminPanel key={item.id}>
      <Text style={styles.heading}>Order #{item.id}</Text><Text style={styles.note}>{item.data.addressSnapshot?.area}, {item.data.addressSnapshot?.city} · {item.data.delivery ? 'Previous agent inactive' : 'Unassigned'}</Text>
      <View style={styles.row}>{members.filter(member => member.data.active).map(member => <AdminButton key={member.uid} compact label={`Assign to ${member.data.displayName}`} disabled={busy} onPress={() => void run(() => api.assign(item.id, member.uid), `Order ${item.id} assigned to ${member.data.displayName}.`)} />)}</View>
      {!members.some(member => member.data.active) ? <Text style={styles.note}>Activate a delivery team member before assigning orders.</Text> : null}
    </AdminPanel>) : <AdminPanel><AdminEmptyState title="No ready delivery orders" detail="Orders appear here after the kitchen marks a delivery order ready." /></AdminPanel>}
  </ScrollView>;
}
const styles = StyleSheet.create({
  page: { padding: 16, paddingBottom: 40, gap: 12 }, title: { color: theme.text, fontSize: 22, fontWeight: '900' }, heading: { color: theme.text, fontSize: 13, fontWeight: '800' },
  note: { color: theme.muted, fontSize: 10, lineHeight: 16, flexShrink: 1 }, uid: { color: theme.muted, fontSize: 9, marginTop: 4 }, memberCopy: { flex: 1, minWidth: 0 }, row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
});
