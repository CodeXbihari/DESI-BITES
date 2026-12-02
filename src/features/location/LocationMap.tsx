import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { LocationMapProps } from './LocationMap.types';

export function LocationMap({ height = 280, emptyMessage = 'Google Maps is supported on Android and web.' }: LocationMapProps) {
  return <View style={[styles.empty, { height }]}><Text>{emptyMessage}</Text></View>;
}
const styles = StyleSheet.create({ empty: { minHeight: 100, alignItems: 'center', justifyContent: 'center', padding: 18, backgroundColor: '#F6F0E7', borderRadius: 12 } });
