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
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  async function add() {
    if (busy) return; setBusy(true); setMessage(''); setFailed(false);
    try {
      await api.upsert(email.trim().toLowerCase(), name.trim(), true);
      setEmail(''); setName(''); setMessage('Delivery access granted to the verified email account.'); onRefresh();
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
    <Text style={styles.note}>The agent must create an account and verify this email with OTP before you grant delivery access.</Text>
    {message ? <StaffNotice message={message} error={failed} /> : null}
    <AdminPanel><Text style={styles.heading}>Grant delivery access</Text>
      <StaffField label="Agent email address" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" maxLength={254} editable={!busy} />
      <StaffField label="Staff name" value={name} onChangeText={setName} maxLength={80} editable={!busy} />
      <AdminButton label={busy ? 'Saving…' : 'Grant delivery access'} disabled={busy || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || name.trim().length < 2} onPress={() => void add()} tone="primary" />
    </AdminPanel>
    <Text style={styles.heading}>Delivery team</Text>
    {members.length ? members.map(member => <AdminPanel key={member.uid}>
      <View style={styles.row}><View style={styles.memberCopy}><Text style={styles.heading}>{member.data.displayName}</Text><Text style={styles.note}>{member.data.email ?? member.data.phoneNumber ?? 'Contact unavailable'} · {member.data.active ? 'Active' : 'Inactive'}</Text><Text selectable numberOfLines={1} ellipsizeMode="middle" style={styles.uid}>UID {member.uid}</Text></View>
        <AdminButton compact label={member.data.active ? 'Deactivate' : 'Activate'} disabled={busy} onPress={() => void run(() => api.setActive(member.uid, !member.data.active), member.data.active ? 'Staff access revoked.' : 'Staff access restored.')} />
        <AdminButton compact label="Remove" disabled={busy} onPress={() => void run(() => api.remove(member.uid), 'Delivery access removed.')} />
      </View>
    </AdminPanel>) : <AdminPanel><AdminEmptyState title="No delivery staff yet" detail="Ask the agent to verify an email account, then grant delivery access using that email address." /></AdminPanel>}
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
