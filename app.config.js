const fs = require('fs');

module.exports = ({ config }) => {
  const target = process.env.DESII_BUILD_TARGET;
  const releaseBuild = process.env.NODE_ENV === 'production'
    || target === 'production' || target === 'web-production';
  if (releaseBuild) {
    // Expo inlines EXPO_PUBLIC_* values into the JavaScript bundle. Strip the
    // local mock credential before Metro reads env values for a release export.
    process.env.EXPO_PUBLIC_ADMIN_DEMO_ENABLED = '0';
    delete process.env.EXPO_PUBLIC_ADMIN_DEMO_PHONE;
    delete process.env.EXPO_PUBLIC_ADMIN_DEMO_OTP;
    if (process.env.EXPO_PUBLIC_AUTH_MODE === 'mock') process.env.EXPO_PUBLIC_AUTH_MODE = 'firebase';
    if (process.env.EXPO_PUBLIC_ADMIN_PREVIEW === '1') {
      throw new Error('Production builds cannot include the Admin preview.');
    }
    throw new Error('Production builds are blocked: this main app still creates orders from local state instead of a verified production backend.');
  }
  const androidConfig = process.env.GOOGLE_SERVICES_JSON || './google-services.json';
  const iosConfig = process.env.GOOGLE_SERVICE_INFO_PLIST || './GoogleService-Info.plist';
  const hasAndroid = fs.existsSync(androidConfig);
  const hasIos = fs.existsSync(iosConfig);
  return {
    ...config,
    ios: {
      ...config.ios,
      ...(hasIos ? {
        googleServicesFile: iosConfig,
        infoPlist: {
          ...config.ios?.infoPlist,
          UIBackgroundModes: [...new Set([...(config.ios?.infoPlist?.UIBackgroundModes || []), 'fetch', 'remote-notification'])],
        },
      } : {}),
    },
    android: { ...config.android, ...(hasAndroid ? { googleServicesFile: androidConfig } : {}) },
    plugins: [
      ...(config.plugins || []),
      ...((hasAndroid || hasIos) ? [
        '@react-native-firebase/app',
        '@react-native-firebase/auth',
      ] : []),
      ['expo-build-properties', {
        android: {
          kotlinVersion: '2.4.20',
          extraMavenRepos: ['https://maven.mappls.com/repository/mappls/'],
        },
        ios: { useFrameworks: 'dynamic' },
      }],
    ],
  };
};
