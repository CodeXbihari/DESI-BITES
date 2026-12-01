import { registerRootComponent } from 'expo';
import { AppRegistry, Platform } from 'react-native';
import React from 'react';

if (Platform.OS === 'android' && process.env.EXPO_PUBLIC_DESII_BACKGROUND_TRACKING_ENABLED === '1') {
  require('./src/features/location/deliveryLocationService');
}

// Native MainActivity selects a different root for the stage1 build type.
// Neither registration imports the other application's component tree.
AppRegistry.registerComponent('DesiiBitesStage1', () => require('./src/backend/Stage1VerificationApp').default);
registerRootComponent(function CustomerRoot(props) {
  const App = require('./App').default;
  return React.createElement(App, props);
});

