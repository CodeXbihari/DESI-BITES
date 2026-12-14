import { registerRootComponent } from 'expo';
import { AppRegistry, Platform } from 'react-native';
import React from 'react';

if (Platform.OS === 'android' && process.env.EXPO_PUBLIC_DESII_BACKGROUND_TRACKING_ENABLED === '1') {
  require('./src/features/location/deliveryLocationService');
}

// The separately named Android stage entry now runs the same application
// stack and Supabase Auth flow as the regular Expo entry.
AppRegistry.registerComponent('DesiiBitesStage1', () => require('./App').default);
registerRootComponent(function CustomerRoot(props) {
  const App = require('./App').default;
  return React.createElement(App, props);
});

