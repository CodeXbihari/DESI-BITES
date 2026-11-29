import React from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { AppleMaps, GoogleMaps } from 'expo-maps';
import type { LocationMapProps } from './LocationMap.types';

const androidKeyConfigured = Boolean(process.env.EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_API_KEY);

export function LocationMap({ markers, height = 280, emptyMessage = 'No authorized locations are available yet.' }: LocationMapProps) {
  if (Platform.OS === 'android' && !androidKeyConfigured) return <View style={[styles.empty, { height }]}><Text>Google Maps is not configured. Add an Android restricted Maps SDK key and rebuild.</Text></View>;
  if (!markers.length) return <View style={[styles.empty, { height }]}><Text>{emptyMessage}</Text></View>;
  const center = { latitude: markers.reduce((sum, item) => sum + item.latitude, 0) / markers.length,
    longitude: markers.reduce((sum, item) => sum + item.longitude, 0) / markers.length };
  if (Platform.OS === 'ios') {
    if (Number.parseInt(Platform.Version, 10) < 17) {
      return <View style={[styles.empty, { height }]}><Text>Live maps require iOS 17 or later.</Text></View>;
    }
    return <AppleMaps.View style={{ height, width: '100%' }} cameraPosition={{ coordinates: center, zoom: markers.length > 1 ? 12 : 15 }}
      markers={markers.map(({ id, latitude, longitude, title }) => ({ id, coordinates: { latitude, longitude }, title }))} />;
  }
  return <GoogleMaps.View style={{ height, width: '100%' }} cameraPosition={{ coordinates: center, zoom: markers.length > 1 ? 12 : 15 }}
    markers={markers.map(marker => ({ id: marker.id, coordinates: { latitude: marker.latitude, longitude: marker.longitude }, title: marker.title, snippet: marker.detail }))} />;
}
const styles = StyleSheet.create({ empty: { minHeight: 100, alignItems: 'center', justifyContent: 'center', padding: 18, backgroundColor: '#F6F0E7', borderRadius: 12 } });
