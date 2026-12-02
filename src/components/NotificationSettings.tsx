import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Switch, Text, View } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { customerEmulatorEnabled } from '../config/customerEmulator';
import { homeTheme } from '../theme/homeTheme';
import { notifyNotificationPreferencesChanged, type NotificationPreferences } from '../services/notificationCallable';

const initial: NotificationPreferences = { customerOrderUpdates: false, staffDeliveryAssignments: false };

export function NotificationSettings({ ownerOnly = false }: { ownerOnly?: boolean }) {
  const { user, isMockAuth } = useAuth();
  const [preferences, setPreferences] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const canPush = !!user && !isMockAuth && !customerEmulatorEnabled() && (Platform.OS === 'web' || Platform.OS === 'android' || Platform.OS === 'ios');

  useEffect(() => {
    if (!canPush) { setLoading(false); return; }
    let active = true;
    setLoading(true);
    const servicePromise = Platform.OS === 'web' ? import('../services/notifications.web') : import('../services/notifications.native');
    void servicePromise.then(service => service.getNotificationPreferences()).then(value => { if (active) setPreferences(value); }).catch(() => {
      if (active) setError('Notification settings are temporarily unavailable.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [canPush, user?.uid]);

  async function update(next: NotificationPreferences) {
    if (!canPush || busy || loading) return;
    setBusy(true); setError(null);
    try {
      const service = Platform.OS === 'web' ? await import('../services/notifications.web') : await import('../services/notifications.native');
      await service.saveNotificationPreferences(next);
      setPreferences(next);
      if (user) notifyNotificationPreferencesChanged(user.uid);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Notification settings could not be saved.');
    } finally { setBusy(false); }
  }

  return <View style={{ paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: homeTheme.border, gap: 8 }}>
    <Text style={{ color: homeTheme.muted, fontSize: 11, lineHeight: 16 }}>
      Turn on alerts when you want order changes on this device. Desi Bites notifications never include your address or phone number. Your device asks for permission only after you enable an alert.
    </Text>
    {canPush ? <>
      {ownerOnly ? <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 42 }}>
        <Text style={{ color: homeTheme.text, fontSize: 12, flex: 1 }}>Shop order and payment alerts</Text>
        <Switch accessibilityLabel="Shop order and payment alerts" value={preferences.ownerNewOrders === true} disabled={busy || loading || preferences.ownerNewOrders === undefined}
          onValueChange={value => void update({ ...preferences, ownerNewOrders: value })} />
      </View> : <>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 42 }}>
        <Text style={{ color: homeTheme.text, fontSize: 12, flex: 1 }}>Customer order updates</Text>
        <Switch accessibilityLabel="Customer order updates" value={preferences.customerOrderUpdates} disabled={busy || loading} onValueChange={value => void update({ ...preferences, customerOrderUpdates: value })} />
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 42 }}>
        <Text style={{ color: homeTheme.text, fontSize: 12, flex: 1 }}>Delivery assignment alerts (approved staff)</Text>
        <Switch accessibilityLabel="Delivery assignment alerts for approved staff" value={preferences.staffDeliveryAssignments} disabled={busy || loading} onValueChange={value => void update({ ...preferences, staffDeliveryAssignments: value })} />
      </View>
      </>}
      {busy || loading ? <ActivityIndicator color={homeTheme.primary} /> : null}
    </> : <Text style={{ color: homeTheme.muted, fontSize: 11 }}>
      Push notifications are available in a configured Web or Android build after Firebase Functions, FCM and platform push credentials are set up.
    </Text>}
    {error ? <Text accessibilityRole="alert" style={{ color: '#B42318', fontSize: 11 }}>{error}</Text> : null}
  </View>;
}
