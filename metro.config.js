const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');
const config = getDefaultConfig(__dirname);
const resolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  // Expo 58's development virtual env independently merges local dotenv files.
  // An explicitly selected environment must keep the launcher's public values.
  if (process.env.EXPO_NO_DOTENV === '1' && moduleName === 'expo/virtual/env') {
    return { type: 'sourceFile', filePath: path.join(__dirname, 'config/explicitClientEnvironment.js') };
  }
  return resolveRequest ? resolveRequest(context, moduleName, platform) : context.resolveRequest(context, moduleName, platform);
};
module.exports = config;
