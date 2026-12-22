import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { homeTheme as theme } from '../../theme/homeTheme';
import type { DeliveryMapProps } from './DeliveryMap';

// The SDK publishes its implementation TS as its entry point. Keep its
// React Native 0.88 type incompatibilities outside the app's typecheck.
type MapplsViews = {
  MapView: React.ComponentType<React.PropsWithChildren<{
    style: StyleProp<ViewStyle>;
    onMapError: () => void;
    onDidFinishLoadingMap: () => void;
  }>>;
  Camera: React.ComponentType<{ centerCoordinate: number[]; zoomLevel: number }>;
  PointAnnotation: React.ComponentType<{
    id: string;
    coordinate: number[];
    anchor: { x: number; y: number };
    children: React.ReactElement;
  }>;
};

export function DeliveryMap({ point, label }: DeliveryMapProps) {
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const enabled = process.env.EXPO_PUBLIC_MAPPLS_ANDROID_ENABLED === '1';
  useEffect(() => {
    if (!enabled || !loading || failed) return;
    const timeout = setTimeout(() => setFailed(true), 15_000);
    return () => clearTimeout(timeout);
  }, [enabled, failed, loading]);
  // A mismatched Mappls registration can throw during native initialization.
  if (!enabled) {
    return <Text style={styles.message}>
      Embedded navigation map is unavailable in this build. Use “Open in navigation app” to reach the displayed address.
    </Text>;
  }

  const { MapView, Camera, PointAnnotation } = require('mappls-map-react-native') as MapplsViews;
  const coordinate = [point.longitude, point.latitude];
  if (failed) {
    return <Text accessibilityRole="alert" style={styles.message}>Map unavailable. Use the destination shown below.</Text>;
  }

  return (
    <View style={styles.frame} accessibilityLabel={label}>
      <MapView
        style={StyleSheet.absoluteFill}
        onMapError={() => setFailed(true)}
        onDidFinishLoadingMap={() => setLoading(false)}
      >
        <Camera centerCoordinate={coordinate} zoomLevel={16} />
        <PointAnnotation id="delivery-destination" coordinate={coordinate} anchor={{ x: 0.5, y: 0.5 }}>
          <View style={styles.marker} />
        </PointAnnotation>
      </MapView>
      {loading && <ActivityIndicator accessibilityLabel="Loading map" color={theme.primary} style={styles.loading} />}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { height: 220, overflow: 'hidden', borderRadius: 16, backgroundColor: theme.card },
  loading: { position: 'absolute', top: 12, right: 12 },
  marker: { width: 20, height: 20, borderRadius: 10, borderWidth: 3, borderColor: theme.background, backgroundColor: theme.primary },
  message: { color: theme.text, padding: 8 },
});
