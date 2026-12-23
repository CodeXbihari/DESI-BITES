import React, { useEffect, useId, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { LocationMapProps } from './LocationMap.types';

type GoogleMapRuntime = { Map: new (node: HTMLElement, options: Record<string, unknown>) => { setCenter(value: { lat: number; lng: number }): void },
  Marker: new (options: Record<string, unknown>) => { setMap(value: unknown): void; setPosition(value: { lat: number; lng: number }): void; setTitle(value: string): void; setDraggable(value: boolean): void; addListener(event: string, callback: () => void): void; getPosition(): { lat(): number; lng(): number } | null } };
declare global { interface Window { google?: { maps: GoogleMapRuntime } } }
const apiKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_WEB_API_KEY ?? '';
const mapplsKey = process.env.EXPO_PUBLIC_MAPPLS_WEB_STATIC_KEY ?? '';

type MapplsMarker = { setPosition(value: { lat: number; lng: number }): void; setDraggable(value?: boolean): void;
  addListener(event: string, callback: () => void): void; getPosition(): { lat: number; lng: number } | { lat(): number; lng(): number }; remove(): void };
type MapplsRuntime = { Map: new (id: string, options: Record<string, unknown>) => { setCenter(value: { lat: number; lng: number }): void };
  Marker: new (options: Record<string, unknown>) => MapplsMarker;
  polyline: new (options: Record<string, unknown>) => { remove(): void } };
declare global { interface Window { mappls?: MapplsRuntime } }

export function LocationMap(props: LocationMapProps) {
  return mapplsKey ? <MapplsLocationMap {...props} /> : <GoogleLocationMap {...props} />;
}

function MapplsLocationMap({ markers, height = 280, emptyMessage = 'No authorized locations are available yet.', onMoveMarker, routePath }: LocationMapProps) {
  const rawId = useId(), id = `mappls-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const map = useRef<InstanceType<MapplsRuntime['Map']> | null>(null), pins = useRef<Map<string, MapplsMarker>>(new Map());
  const route = useRef<{ remove(): void } | null>(null);
  const moveMarker = useRef(onMoveMarker);
  moveMarker.current = onMoveMarker;
  const [ready, setReady] = useState(Boolean(window.mappls)), [failed, setFailed] = useState(false);
  useEffect(() => {
    if (window.mappls) { setReady(true); return; }
    const existing = document.querySelector<HTMLScriptElement>('script[data-desi-mappls="true"]');
    const loaded = () => setReady(Boolean(window.mappls));
    if (existing) { existing.addEventListener('load', loaded, { once: true }); return () => existing.removeEventListener('load', loaded); }
    const script = document.createElement('script');
    script.dataset.desiMappls = 'true'; script.async = true;
    script.src = `https://sdk.mappls.com/map/sdk/web?v=3.0&access_token=${encodeURIComponent(mapplsKey)}`;
    script.onload = loaded;
    script.onerror = () => setFailed(true);
    document.head.appendChild(script);
  }, []);
  useEffect(() => {
    if (!ready || !window.mappls || !markers.length) return;
    const center = { lat: markers[0].latitude, lng: markers[0].longitude };
    if (!map.current) map.current = new window.mappls.Map(id, { center, zoom: markers.length > 1 ? 12 : 16 });
    map.current.setCenter(center);
    const activeIds = new Set(markers.map(marker => marker.id));
    for (const [markerId, pin] of pins.current) if (!activeIds.has(markerId)) { pin.remove(); pins.current.delete(markerId); }
    for (const marker of markers) {
      const position = { lat: marker.latitude, lng: marker.longitude };
      const existing = pins.current.get(marker.id);
      if (existing) { existing.setPosition(position); if (onMoveMarker) existing.setDraggable(true); continue; }
      const pin = new window.mappls.Marker({ map: map.current, position, title: marker.title, draggable: Boolean(onMoveMarker) });
      pin.addListener('dragend', () => {
        const value = pin.getPosition();
        const latitude = typeof value.lat === 'function' ? value.lat() : value.lat;
        const longitude = typeof value.lng === 'function' ? value.lng() : value.lng;
        if (Number.isFinite(latitude) && Number.isFinite(longitude)) moveMarker.current?.({ latitude, longitude });
      });
      pins.current.set(marker.id, pin);
    }
  }, [ready, markers, onMoveMarker, id]);
  useEffect(() => {
    route.current?.remove(); route.current = null;
    if (ready && map.current && window.mappls && routePath && routePath.length > 1) {
      route.current = new window.mappls.polyline({ map: map.current,
        path: routePath.map(point => ({ lat: point.latitude, lng: point.longitude })), strokeColor: '#7A2029', strokeOpacity: 0.9, strokeWeight: 5 });
    }
  }, [ready, routePath]);
  useEffect(() => () => { route.current?.remove(); for (const pin of pins.current.values()) pin.remove(); pins.current.clear(); }, []);
  if (!markers.length) return <View style={[styles.empty, { height }]}><Text>{emptyMessage}</Text></View>;
  if (failed) return <View style={[styles.empty, { height }]}><Text>Mappls could not load. Check the Web app domain whitelist and map access.</Text></View>;
  return <div id={id} style={{ height, width: '100%', borderRadius: 12, overflow: 'hidden' }}>{!ready ? 'Loading Mappls…' : null}</div>;
}

function GoogleLocationMap({ markers, height = 280, emptyMessage = 'No authorized locations are available yet.', onMoveMarker }: LocationMapProps) {
  const node = useRef<HTMLDivElement>(null), map = useRef<InstanceType<GoogleMapRuntime['Map']> | null>(null), pins = useRef<Map<string, InstanceType<GoogleMapRuntime['Marker']>>>(new Map());
  const moveMarker = useRef(onMoveMarker);
  moveMarker.current = onMoveMarker;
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
      if (existing) { existing.setPosition(position); existing.setTitle(`${marker.title}${marker.detail ? ` · ${marker.detail}` : ''}`); existing.setDraggable(Boolean(onMoveMarker)); }
      else {
        const pin = new window.google.maps.Marker({ map: map.current, position, draggable: Boolean(onMoveMarker), title: `${marker.title}${marker.detail ? ` · ${marker.detail}` : ''}` });
        pin.addListener('dragend', () => { const point = pin.getPosition(); if (point) moveMarker.current?.({ latitude: point.lat(), longitude: point.lng() }); });
        pins.current.set(marker.id, pin);
      }
    }
  }, [ready, markers]);
  if (!markers.length) return <View style={[styles.empty, { height }]}><Text>{emptyMessage}</Text></View>;
  if (!apiKey) return <View style={[styles.empty, { height }]}><Text>Google Maps is not configured. Add a website-restricted Maps JavaScript API key.</Text></View>;
  if (failed) return <View style={[styles.empty, { height }]}><Text>Google Maps could not load. Check the website key restrictions and Maps JavaScript API configuration.</Text></View>;
  return ready ? <div ref={node} style={{ height, width: '100%', borderRadius: 12, overflow: 'hidden' }} /> : <View style={[styles.empty, { height }]}><Text>Loading Google Maps…</Text></View>;
}
const styles = StyleSheet.create({ empty: { minHeight: 100, alignItems: 'center', justifyContent: 'center', padding: 18, backgroundColor: '#F6F0E7', borderRadius: 12 } });
