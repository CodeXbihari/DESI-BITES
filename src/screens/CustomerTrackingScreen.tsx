import React, { useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { homeTheme as theme } from '../theme/homeTheme';
import type { Order } from '../types';
import { configuredCafeCoordinates, googleMapsDirectionsUrl, mapplsBikingUrl, validCoordinates } from '../features/maps/coordinates';
import { DeliveryMap } from '../features/maps/DeliveryMap';

const steps = [
  { status: 'confirmed', title: 'Order confirmed' },
  { status: 'preparing', title: 'Preparing your food' },
  { status: 'on_the_way', title: 'Out for delivery' },
  { status: 'delivered', title: 'Delivered' },
] as const;

export function CustomerTrackingScreen({ order, onBack }: { order?: Order; onBack: () => void }) {
  const [mapsError, setMapsError] = useState('');
  const activeStep = order ? steps.findIndex(step => step.status === order.status) : -1;
  const point = order?.fulfillment === 'pickup' ? configuredCafeCoordinates() : order?.deliveryCoordinates;
  const destinationAddress = order?.fulfillment === 'pickup' ? undefined : order?.deliveryAddress;
  const mapplsUrl = Platform.OS === 'android' && point && validCoordinates(point) ? mapplsBikingUrl(point) : undefined;
  const mapsUrl = mapplsUrl ?? googleMapsDirectionsUrl(point, destinationAddress);
  const embeddedMapEnabled = Platform.OS === 'android'
    && process.env.EXPO_PUBLIC_MAPPLS_ANDROID_ENABLED === '1'
    && Boolean(point);

  async function openDestinationInMaps() {
    if (!mapsUrl) return;
    setMapsError('');
    if (mapplsUrl && point) {
      try {
        await Linking.openURL(mapplsBikingUrl(point, true));
        return;
      } catch {
        // Continue with Mappls universal link if the app is not installed.
        try {
          await Linking.openURL(mapplsUrl);
          return;
        } catch {
          // Google Maps remains the last-resort fallback below.
        }
      }
    }
    try {
      await Linking.openURL(googleMapsDirectionsUrl(point, destinationAddress) ?? mapsUrl);
    } catch {
      setMapsError('Maps could not be opened. Use the delivery address shown below.');
    }
  }

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to Orders" onPress={onBack} style={styles.back}>
          <Ionicons name="arrow-back" color={theme.primary} size={24} />
        </Pressable>
        <Text accessibilityRole="header" style={styles.title}>Track your order</Text>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        {order ? (
          <>
            <View style={styles.summary}>
              <Text style={styles.summaryDetail}>Order {order.id}</Text>
              <Text style={styles.summaryTitle}>{steps[activeStep]?.title ?? 'Status unavailable'}</Text>
              <Text style={styles.summaryDetail}>{order.date}</Text>
            </View>
            {point && <DeliveryMap point={point} label={order.fulfillment === 'pickup' ? 'Cafe pickup map' : 'Delivery destination map'} />}
            {!embeddedMapEnabled && (
              <View style={styles.locationCard}>
                <Text accessibilityRole="header" style={styles.sectionTitle}>Location</Text>
                <Text style={styles.copy}>
                  {point
                    ? 'An embedded map is not enabled on this platform. Open the saved destination in Maps.'
                    : destinationAddress?.trim()
                      ? 'This order has an address but no precise map pin. Search the address in Maps.'
                      : 'A map location is not available for this order. The cafe location may need configuration.'}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Open destination in Maps"
                  disabled={!mapsUrl}
                  onPress={() => void openDestinationInMaps()}
                  style={[styles.mapsButton, !mapsUrl && styles.mapsButtonDisabled]}
                >
                  <Ionicons name="navigate-outline" size={19} color={theme.background} />
                  <Text style={styles.mapsButtonText}>{mapplsUrl ? 'Open in Mappls' : 'Open in Maps'}</Text>
                </Pressable>
                {mapsError ? <Text accessibilityRole="alert" style={styles.mapsError}>{mapsError}</Text> : null}
              </View>
            )}
            {embeddedMapEnabled && (
              <View style={styles.locationCard}>
                <Text style={styles.copy}>Map shows the saved destination pin. Live rider tracking is not connected yet.</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Open destination in Maps"
                  disabled={!mapsUrl}
                  onPress={() => void openDestinationInMaps()}
                  style={[styles.mapsButton, !mapsUrl && styles.mapsButtonDisabled]}
                >
                  <Ionicons name="navigate-outline" size={19} color={theme.background} />
                  <Text style={styles.mapsButtonText}>{mapplsUrl ? 'Open in Mappls' : 'Open in Maps'}</Text>
                </Pressable>
                {mapsError ? <Text accessibilityRole="alert" style={styles.mapsError}>{mapsError}</Text> : null}
              </View>
            )}
            <View style={styles.card}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>Order progress</Text>
              {steps.map((step, index) => (
                <View key={step.status} style={styles.line}>
                  <Ionicons
                    name={index < activeStep ? 'checkmark-circle' : index === activeStep ? 'radio-button-on' : 'ellipse-outline'}
                    color={index <= activeStep ? theme.primary : theme.muted}
                    size={22}
                  />
                  <Text style={index === activeStep ? styles.current : styles.copy}>
                    {step.title}{index === activeStep ? ' · Current' : ''}
                  </Text>
                </View>
              ))}
            </View>
            <View style={styles.card}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>{order.fulfillment === 'pickup' ? 'Pickup' : 'Delivery address'}</Text>
              <Text style={styles.copy}>{order.fulfillment === 'pickup' ? 'Collect your order at the cafe.' : order.deliveryAddress.trim() || 'Delivery address unavailable.'}</Text>
              {order.deliveryCoordinates && <Text style={styles.copy}>Location attached to this order.</Text>}
            </View>
            <View style={styles.card}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>Order summary</Text>
              {order.items.map(item => (
                <Text key={item.product.id} style={styles.copy}>{item.quantity} × {item.product.name}</Text>
              ))}
              <Text style={styles.current}>Total ₹{order.totalAmount.toFixed(2)}</Text>
            </View>
          </>
        ) : (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Order unavailable</Text>
            <Text style={styles.copy}>Go back to Orders to choose another order.</Text>
          </View>
        )}
        <Pressable accessibilityRole="button" onPress={onBack} style={styles.button}>
          <Text style={styles.buttonText}>Back to Orders</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.background },
  header: { backgroundColor: theme.header, borderBottomWidth: 1, borderColor: theme.border, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 8 },
  back: { width: 44, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  title: { flexShrink: 1, fontSize: 21, fontWeight: '800', color: theme.text },
  content: { width: '100%', maxWidth: 580, alignSelf: 'center', padding: 16, gap: 12 },
  summary: { backgroundColor: theme.primaryDark, borderRadius: 18, padding: 18, gap: 6 },
  summaryTitle: { color: theme.background, fontSize: 22, fontWeight: '800' },
  summaryDetail: { color: theme.header, fontSize: 14 },
  card: { backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, borderRadius: 16, padding: 15, gap: 10 },
  locationCard: { backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, borderRadius: 16, padding: 15, gap: 10 },
  sectionTitle: { color: theme.text, fontSize: 17, fontWeight: '800' },
  line: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  copy: { color: theme.text, fontSize: 14, flexShrink: 1 },
  current: { color: theme.primary, fontSize: 14, fontWeight: '800', flexShrink: 1 },
  button: { minHeight: 46, backgroundColor: theme.primary, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: theme.background, fontWeight: '800' },
  mapsButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 14, backgroundColor: theme.primary, borderRadius: 12 },
  mapsButtonDisabled: { opacity: 0.45 },
  mapsButtonText: { color: theme.background, fontWeight: '800' },
  mapsError: { color: theme.primary, fontSize: 13, fontWeight: '700' },
});
