module.exports = {
  dependencies: {
    // Register iOS separately before linking the native Mappls SDK there.
    'mappls-map-react-native': { platforms: { ios: null } },
  },
};
