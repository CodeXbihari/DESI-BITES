import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { LocationMapProps } from './LocationMap.types';

type GoogleMapRuntime = { Map: new (node: HTMLElement, options: Record<string, unknown>) => { setCenter(value: { lat: number; lng: number }): void },
  Marker: new (options: Record<string, unknown>) => { setMap(value: unknown): void; setPosition(value: { lat: number; lng: number }): void; setTitle(value: string): void } };
declare global { interface Window { google?: { maps: GoogleMapRuntime } } }
const apiKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_WEB_API_KEY ?? '';

export function LocationMap({ markers, height = 280, emptyMessage = 'No authorized locations are available yet.' }: LocationMapProps) {
  const node = useRef<HTMLDivElement>(null), map = useRef<InstanceType<GoogleMapRuntime['Map']> | null>(null), pins = useRef<Map<string, InstanceType<GoogleMapRuntime['Marker']>>>(new Map());
  const [ready, setReady] = useState(Boolean(window.google?.maps)), [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!apiKey || window.google?.maps) { setReady(Boolean(window.google?.maps)); return; }
    const existing = document.querySelector<HTMLScriptElement>('script[data-desi-google-maps="true"]');
    if (existing) { existing.addEventListener('load', () => setReady(Boolean(window.google?.maps)), { once: true }); return; }
    const script = document.createElement('script');
    script.dataset.desiGoogleMaps = 'true'; script.async = true;
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}`;
    script.onload = () => setReady(Boolean(window.google?.maps));
    script.onerror = () => setFailed(true);
    document.head.appendChild(script);
  }, []);
  useEffect(() => {
    if (!ready || !node.current || !window.google?.maps || !markers.length) return;
    const center = { lat: markers[0].latitude, lng: markers[0].longitude };
    if (!map.current) map.current = new window.google.maps.Map(node.current, { center, zoom: markers.length > 1 ? 12 : 15, mapTypeControl: false, streetViewControl: false, fullscreenControl: false });
    map.current.setCenter(center);
    const activeIds = new Set(markers.map(marker => marker.id));
    for (const [id, pin] of pins.current) if (!activeIds.has(id)) { pin.setMap(null); pins.current.delete(id); }
    for (const marker of markers) {
      const position = { lat: marker.latitude, lng: marker.longitude }, existing = pins.current.get(marker.id);
      if (existing) { existing.setPosition(position); existing.setTitle(`${marker.title}${marker.detail ? ` · ${marker.detail}` : ''}`); }
      else pins.current.set(marker.id, new window.google.maps.Marker({ map: map.current, position, title: `${marker.title}${marker.detail ? ` · ${marker.detail}` : ''}` }));
    }
  }, [ready, markers]);
  if (!markers.length) return <View style={[styles.empty, { height }]}><Text>{emptyMessage}</Text></View>;
  if (!apiKey) return <View style={[styles.empty, { height }]}><Text>Google Maps is not configured. Add a website-restricted Maps JavaScript API key.</Text></View>;
  if (failed) return <View style={[styles.empty, { height }]}><Text>Google Maps could not load. Check the website key restrictions and Maps JavaScript API configuration.</Text></View>;
  return ready ? <div ref={node} style={{ height, width: '100%', borderRadius: 12, overflow: 'hidden' }} /> : <View style={[styles.empty, { height }]}><Text>Loading Google Maps…</Text></View>;
}
const styles = StyleSheet.create({ empty: { minHeight: 100, alignItems: 'center', justifyContent: 'center', padding: 18, backgroundColor: '#F6F0E7', borderRadius: 12 } });
