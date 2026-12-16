import React from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import { useCustomerMenu } from '../context/CustomerMenuContext';
import { homeTheme } from '../theme/homeTheme';

export function CustomerMenuStatus() {
  const { items, loading, error, source, retry, deliveryEnabled } = useCustomerMenu();
  return <View style={{ padding: 14, gap: 8 }}>
    {source !== 'production' && <Text style={{ color: homeTheme.muted }}>
      {source === 'demo' ? 'Local demo menu · bundled catalog' : 'Local emulator menu · test data'}
    </Text>}
    {loading ? <><ActivityIndicator color={homeTheme.primary} /><Text>{items.length ? 'Loading menu… Showing saved menu while refreshing.' : 'Loading menu…'}</Text></> : error ?
      <><Text accessibilityRole="alert">{error}</Text>{items.length > 0 && <Text>Showing the saved menu. Prices and availability are checked again before ordering.</Text>}<TouchableOpacity accessibilityRole="button" onPress={retry}><Text style={{ color: homeTheme.primary }}>Retry menu</Text></TouchableOpacity></> :
      items.length === 0 ? <Text>No menu items are available.</Text> : null}
    {!loading && !error && deliveryEnabled === false ? <Text accessibilityLiveRegion="polite" style={{ color: homeTheme.primary }}>Delivery is currently unavailable. Pickup remains available.</Text> : null}
  </View>;
}
