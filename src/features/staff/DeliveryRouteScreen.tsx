import React, { useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { homeTheme as theme } from '../../theme/homeTheme';
import { configuredCafeCoordinates, mapplsBikingUrl, validCoordinates } from '../maps/coordinates';
import { DeliveryMap } from '../maps/DeliveryMap';
import { StaffButton, StaffNotice, StatusBadge, staffStyles } from './StaffUI';
import { deliveryAction, deliveryStatusLabel, type DeliveryOrder } from './staffDemo';

interface Props {
  order: DeliveryOrder;
  onBack: () => void;
  onAdvance: () => void;
  busy: boolean;
  error: string;
  notice: string;
}

export function DeliveryRouteScreen({ order, onBack, onAdvance, busy, error, notice }: Props) {
  const [mapError, setMapError] = useState('');
  const pickup = order.status === 'assigned' || order.status === 'accepted';
  const complete = order.status === 'delivered';
  const dropOff = order.address.trim();
  const cafe = configuredCafeCoordinates();
  const point = pickup ? cafe : order.deliveryCoordinates;
  const mapplsUrl = !complete && point && validCoordinates(point) ? mapplsBikingUrl(point) : undefined;
  const addressUrl = !pickup && !complete && dropOff
    ? 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(dropOff)
    : undefined;
  const destination = mapplsUrl ?? addressUrl;
  const action = deliveryAction[order.status];

  async function openMaps() {
    if (!destination) return;
    setMapError('');
    if (point && Platform.OS === 'android') {
      try { await Linking.openURL(mapplsBikingUrl(point, true)); return; }
      catch { /* Fall through to the HTTPS deep link. */ }
    }
    try {
      await Linking.openURL(destination);
    } catch {
      setMapError('Could not open Maps. Try again or use the address shown above.');
    }
  }

  return (
    <SafeAreaView style={staffStyles.screen}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to assigned orders" onPress={onBack} style={styles.back}>
          <Ionicons name="arrow-back" color={theme.primary} size={24} />
        </Pressable>
        <Text accessibilityRole="header" style={staffStyles.title}>Delivery route</Text>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={staffStyles.card}>
          <Text style={staffStyles.eyebrow}>DEVELOPMENT DEMO</Text>
          <Text style={staffStyles.sectionTitle}>Order #{order.id}</Text>
          <StatusBadge label={deliveryStatusLabel[order.status]} active={complete} />
        </View>
        {mapplsUrl && point && (
          <DeliveryMap key={mapplsUrl} point={point} label={pickup ? 'Cafe pickup map' : 'Customer drop-off map'} />
        )}
        <View style={staffStyles.card}>
          <Text accessibilityRole="header" style={staffStyles.sectionTitle}>Route stops</Text>
          <View style={[styles.stop, pickup && styles.current]}>
            <Ionicons name={pickup ? 'storefront-outline' : 'checkmark-circle'} size={22} color={theme.primary} />
            <View style={styles.stopCopy}>
              <Text style={staffStyles.label}>Restaurant pickup{pickup ? ' · Next stop' : ' · Complete'}</Text>
              {pickup && <Text style={staffStyles.muted}>{cafe ? 'Cafe pickup location confirmed.' : 'Cafe pickup location is unavailable.'}</Text>}
            </View>
          </View>
          <View style={[styles.stop, !pickup && !complete && styles.current]}>
            <Ionicons name={complete ? 'checkmark-circle' : 'location-outline'} size={22} color={theme.primary} />
            <View style={styles.stopCopy}>
              <Text style={staffStyles.label}>Customer drop-off{complete ? ' · Complete' : pickup ? '' : ' · Next stop'}</Text>
              <Text style={staffStyles.text}>{dropOff || 'Drop-off address unavailable.'}</Text>
            </View>
          </View>
          {!complete && (
            <StaffButton primary label={mapplsUrl ? 'Open in Mappls' : 'Open in Maps'} icon="navigate-outline" disabled={!destination || busy} onPress={() => void openMaps()} />
          )}
        </View>
        {mapError ? <StaffNotice message={mapError} error /> : null}
        {error ? <StaffNotice message={error} error /> : null}
        {notice ? <StaffNotice message={notice} /> : null}
        {action ? <StaffButton label={action.label} onPress={onAdvance} busy={busy} disabled={busy} /> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: { backgroundColor: theme.header, borderBottomWidth: 1, borderColor: theme.border, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  back: { width: 44, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  content: { padding: 16, gap: 12, width: '100%', maxWidth: 580, alignSelf: 'center' },
  stop: { flexDirection: 'row', alignItems: 'flex-start', gap: 9, padding: 12, borderWidth: 1, borderColor: theme.border, borderRadius: 12 },
  current: { backgroundColor: theme.header, borderColor: theme.gold },
  stopCopy: { flex: 1, gap: 5 },
});
