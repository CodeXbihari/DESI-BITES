import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { homeTheme as theme } from '../../../theme/homeTheme';
import { useAdminDemo } from '../state/AdminDemoContext';
import { getSalesSummary } from '../data/mockAdminData';
import type { AdminOrder, AdminPage } from '../types';
import { AdminButton, AdminDemoLabel, AdminEmptyState, AdminMetric, AdminPageTitle, AdminPanel, AdminSectionTitle, AdminStatusPill } from '../components/AdminUI';

interface Props {
  onNavigate: (page: AdminPage) => void;
  onOpenOrder: (orderId: string) => void;
  onAddMenu: () => void;
}

export function AdminDashboardScreen({ onNavigate, onOpenOrder, onAddMenu }: Props) {
  const { orders, customers, settings, updateSettings } = useAdminDemo();
  const sales = getSalesSummary('today');
  const pending = orders.filter(order => ['new', 'accepted', 'preparing'].includes(order.status)).length;
  const completed = orders.filter(order => order.status === 'completed').length;
  const recentOrders = [...orders].sort((a, b) => b.placedAt.localeCompare(a.placedAt)).slice(0, 4);

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <AdminPageTitle title="Good morning, Riya" subtitle="Here’s what’s happening at your restaurant today." action={<AdminDemoLabel />} />
      <View style={styles.metrics}>
        <AdminMetric label="Today’s sales" value={`₹${sales.total.toLocaleString('en-IN')}`} note="Demo revenue" icon="cash-outline" />
        <AdminMetric label="Orders today" value={String(sales.orders)} note="From the demo order feed" icon="receipt-outline" />
        <AdminMetric label="Pending orders" value={String(pending)} note="Needs your attention" icon="time-outline" accent />
        <AdminMetric label="Completed" value={String(completed)} note="Demo orders delivered" icon="checkmark-done-outline" />
        <AdminMetric label="Total customers" value={customers.length.toLocaleString('en-IN')} note="Sample customer list" icon="people-outline" />
      </View>

      <View style={styles.quickRow}>
        <Text style={styles.quickLabel}>Quick actions</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quickButtons}>
          <AdminButton label="Add dish" icon="add" tone="primary" onPress={onAddMenu} compact />
          <AdminButton label="Manage inventory" icon="cube-outline" onPress={() => onNavigate('inventory')} compact />
          <AdminButton label="Review orders" icon="receipt-outline" onPress={() => onNavigate('orders')} compact />
        </ScrollView>
      </View>

      <View style={styles.mainGrid}>
        <AdminPanel style={styles.salesPanel}>
          <View style={styles.rushToggleRow}>
            <View style={styles.rushToggleCopy}>
              <AdminSectionTitle title="Rush-hour mode" trailing={<AdminStatusPill status={settings.rushHourEnabled ? 'active' : 'inactive'} label={settings.rushHourEnabled ? 'ON' : 'OFF'} />} />
              <Text style={styles.secondary}>Pause or resume peak-hour handling. Demo setting only.</Text>
            </View>
            <Pressable accessibilityRole="switch" accessibilityState={{ checked: settings.rushHourEnabled }} accessibilityLabel="Rush-hour mode" onPress={() => updateSettings({ rushHourEnabled: !settings.rushHourEnabled })} style={[styles.rushSwitch, settings.rushHourEnabled && styles.rushSwitchOn]}>
              <View style={[styles.rushKnob, settings.rushHourEnabled && styles.rushKnobOn]} />
            </Pressable>
          </View>
          {settings.rushHourEnabled ? <View style={styles.extraPrepRow}>
            <View style={styles.extraPrepCopy}><Text style={styles.extraPrepTitle}>Extra preparation time</Text><Text style={styles.secondary}>Added to customer estimates during rush hour.</Text></View>
            <Pressable accessibilityRole="button" accessibilityLabel="Decrease rush-hour preparation time" disabled={settings.rushHourExtraMinutes <= 5} onPress={() => updateSettings({ rushHourExtraMinutes: Math.max(5, settings.rushHourExtraMinutes - 5) })} style={[styles.stepButton, settings.rushHourExtraMinutes <= 5 && styles.stepDisabled]}><Ionicons name="remove" size={18} color={theme.primary}/></Pressable>
            <Text style={styles.extraPrepValue}>{settings.rushHourExtraMinutes} min</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Increase rush-hour preparation time" disabled={settings.rushHourExtraMinutes >= 60} onPress={() => updateSettings({ rushHourExtraMinutes: Math.min(60, settings.rushHourExtraMinutes + 5) })} style={[styles.stepButton, settings.rushHourExtraMinutes >= 60 && styles.stepDisabled]}><Ionicons name="add" size={18} color={theme.primary}/></Pressable>
          </View> : null}
        </AdminPanel>
      </View>

      <AdminPanel>
        <AdminSectionTitle title="Recent orders" trailing={<Pressable onPress={() => onNavigate('orders')} accessibilityRole="button"><Text style={styles.linkText}>All orders ›</Text></Pressable>} />
        {recentOrders.length ? recentOrders.map(order => <RecentOrderRow key={order.id} order={order} onPress={() => onOpenOrder(order.id)} />) : <AdminEmptyState title="No recent orders" detail="New demo orders will show up here." />}
      </AdminPanel>

      <AdminPanel>
        <AdminSectionTitle title="Restaurant status" trailing={<AdminStatusPill status={settings.isOpen && settings.acceptingOrders ? 'active' : 'inactive'} label={settings.isOpen && settings.acceptingOrders ? 'Open · accepting orders' : 'Paused'} />} />
        <Text style={styles.secondary}>{settings.name} · {settings.openingHours}</Text>
        <Pressable onPress={() => onNavigate('settings')} accessibilityRole="button" style={styles.manageStatus}>
          <Text style={styles.linkText}>Manage restaurant settings</Text><Ionicons name="arrow-forward" size={15} color={theme.primary} />
        </Pressable>
      </AdminPanel>
    </ScrollView>
  );
}

function RecentOrderRow({ order, onPress }: { order: AdminOrder; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`Open order ${order.id}`} style={styles.orderRow}>
      <View style={styles.orderIdBlock}><Text style={styles.orderId}>#{order.id}</Text><Text style={styles.secondary}>{order.placedAt}</Text></View>
      <View style={styles.orderCustomer}><Text style={styles.orderName} numberOfLines={1}>{order.customerName}</Text><Text style={styles.secondary}>{order.items.reduce((sum, item) => sum + item.quantity, 0)} items</Text></View>
      <Text style={styles.orderTotal}>₹{order.total}</Text>
      <AdminStatusPill status={order.status} />
      <Ionicons name="chevron-forward" size={16} color={theme.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 28, gap: 2 },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 7 },
  quickRow: { marginBottom: 12 },
  quickLabel: { color: theme.muted, fontSize: 10, fontWeight: '800', letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 7 },
  quickButtons: { gap: 8, paddingRight: 12 },
  mainGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  salesPanel: { flexGrow: 1, flexBasis: 300, marginBottom: 0 },
  rushToggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rushToggleCopy: { flex: 1 },
  rushSwitch: { width: 48, height: 28, borderRadius: 14, padding: 3, justifyContent: 'center', backgroundColor: theme.border },
  rushSwitchOn: { backgroundColor: theme.primary },
  rushKnob: { width: 22, height: 22, borderRadius: 11, backgroundColor: theme.card, alignSelf: 'flex-start' },
  rushKnobOn: { alignSelf: 'flex-end' },
  extraPrepRow: { flexDirection: 'row', alignItems: 'center', gap: 7, borderTopWidth: 1, borderTopColor: theme.border, marginTop: 12, paddingTop: 12 },
  extraPrepCopy: { flex: 1, minWidth: 100 },
  extraPrepTitle: { color: theme.text, fontSize: 11, fontWeight: '800' },
  extraPrepValue: { minWidth: 48, textAlign: 'center', color: theme.primary, fontSize: 12, fontWeight: '900' },
  stepButton: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.header, borderWidth: 1, borderColor: theme.border },
  stepDisabled: { opacity: 0.4 },
  secondary: { color: theme.muted, fontSize: 10, marginTop: 3 },
  linkText: { color: theme.primary, fontSize: 11, fontWeight: '800' },
  orderRow: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, borderTopWidth: 1, borderTopColor: theme.border },
  orderIdBlock: { flex: 1, minWidth: 82 },
  orderId: { color: theme.text, fontSize: 11, fontWeight: '800' },
  orderCustomer: { flex: 1, minWidth: 65 },
  orderName: { color: theme.text, fontSize: 11, fontWeight: '700' },
  orderTotal: { color: theme.text, fontSize: 11, fontWeight: '800' },
  manageStatus: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingTop: 12 },
});
