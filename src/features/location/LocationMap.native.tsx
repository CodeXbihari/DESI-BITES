import React, { Component, useEffect, useState, type ErrorInfo, type ReactNode } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { AppleMaps, GoogleMaps } from 'expo-maps';
import type { LocationMapProps } from './LocationMap.types';

export function LocationMap({ markers, height = 280, emptyMessage = 'No authorized locations are available yet.' }: LocationMapProps) {
  if (Platform.OS === 'android') return <AndroidMapplsLocationMap markers={markers} height={height} emptyMessage={emptyMessage} />;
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

type MapplsViews = {
  MapView: React.ComponentType<React.PropsWithChildren<{ style: StyleProp<ViewStyle>; onMapError: () => void; onDidFinishLoadingMap: () => void }>>;
  Camera: React.ComponentType<{ centerCoordinate: number[]; zoomLevel: number }>;
  PointAnnotation: React.ComponentType<{ id: string; coordinate: number[]; anchor: { x: number; y: number }; draggable?: boolean; onDragEnd?: (event: { geometry: { coordinates: number[] } }) => void; children: React.ReactElement }>;
};

class MapRenderBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(_error: Error, _info: ErrorInfo) {}
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

function AndroidMapplsLocationMap({ markers, height, emptyMessage, onMoveMarker }: LocationMapProps) {
  const [loading, setLoading] = useState(true), [failed, setFailed] = useState(false), [mapViews, setMapViews] = useState<MapplsViews | null>(null);
  const enabled = process.env.EXPO_PUBLIC_MAPPLS_ANDROID_ENABLED === '1';
  useEffect(() => {
    if (!enabled || !loading || failed) return;
    const timeout = setTimeout(() => setFailed(true), 15_000);
    return () => clearTimeout(timeout);
  }, [enabled, failed, loading]);
  useEffect(() => {
    if (!enabled) return;
    try {
      setMapViews(require('mappls-map-react-native') as MapplsViews);
    } catch {
      setFailed(true);
    }
  }, [enabled]);
  if (!markers.length) return <View style={[styles.empty, { height }]}><Text>{emptyMessage}</Text></View>;
  if (!enabled) return <View style={[styles.empty, { height }]}><Text>Mappls maps are not enabled in this Android build.</Text></View>;
  if (failed) return <View style={[styles.empty, { height }]}><Text>Mappls could not load. Open the destination in Maps or check Mappls app registration.</Text></View>;
  if (!mapViews) return <View style={[styles.mapFrame, styles.empty, { height }]}><ActivityIndicator accessibilityLabel="Loading map" color="#7A2029" /></View>;
  const { MapView, Camera, PointAnnotation } = mapViews;
  const center = [markers.reduce((sum, marker) => sum + marker.longitude, 0) / markers.length,
    markers.reduce((sum, marker) => sum + marker.latitude, 0) / markers.length];
  return <View style={[styles.mapFrame, { height }]}>
    <MapRenderBoundary fallback={<View style={[styles.empty, { height }]}><Text>Mappls could not load. Open the destination in Maps or check Mappls app registration.</Text></View>}>
      <MapView style={StyleSheet.absoluteFill} onMapError={() => setFailed(true)} onDidFinishLoadingMap={() => setLoading(false)}>
        <Camera centerCoordinate={center} zoomLevel={markers.length > 1 ? 12 : 15} />
        {markers.map(marker => <PointAnnotation key={marker.id} id={marker.id} coordinate={[marker.longitude, marker.latitude]} anchor={{ x: 0.5, y: 0.5 }} draggable={Boolean(onMoveMarker)}
          onDragEnd={event => { const [longitude, latitude] = event.geometry.coordinates; if (Number.isFinite(latitude) && Number.isFinite(longitude)) onMoveMarker?.({ latitude, longitude }); }}>
          <View style={styles.marker}><View style={styles.markerDot} /></View>
        </PointAnnotation>)}
      </MapView>
    </MapRenderBoundary>
    {loading ? <ActivityIndicator accessibilityLabel="Loading map" color="#7A2029" style={styles.spinner} /> : null}
  </View>;
}

const styles = StyleSheet.create({
  empty: { minHeight: 100, alignItems: 'center', justifyContent: 'center', padding: 18, backgroundColor: '#F6F0E7', borderRadius: 12 },
  mapFrame: { width: '100%', overflow: 'hidden', borderRadius: 12, backgroundColor: '#F6F0E7' },
  spinner: { position: 'absolute', top: 12, right: 12 },
  marker: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFF8EF', borderWidth: 2, borderColor: '#7A2029' },
  markerDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#7A2029' },
});
