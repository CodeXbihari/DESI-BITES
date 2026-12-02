module.exports = {
  dependencies: {
    'mappls-map-react-native': {
      platforms: {
        ios: null,
        ...(process.env.EXPO_PUBLIC_MAPPLS_ANDROID_ENABLED !== '1' ? { android: null } : {}),
      },
    },
  },
};
