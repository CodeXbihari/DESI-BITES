const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');
const config = getDefaultConfig(__dirname);
const resolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName.endsWith('/staging/shopContext') && process.env.EXPO_PUBLIC_STAGING_DEMO_AUTH !== '1') {
    return { type: 'sourceFile', filePath: path.join(__dirname, 'src/config/noStagingShop.ts') };
  }
  if (moduleName.endsWith('/staging/demoLoginEntry')) {
    const demo = process.env.EXPO_PUBLIC_STAGING_DEMO_AUTH === '1';
    if (demo && (process.env.EXPO_PUBLIC_DESII_ENVIRONMENT !== 'staging'
      || process.env.EXPO_PUBLIC_SUPABASE_URL !== 'https://wfjsjsmbesykvvbcsqft.supabase.co')) {
      throw new Error('Demo authentication cannot target production.');
    }
    return { type: 'sourceFile', filePath: path.join(__dirname, demo
      ? 'src/staging/demoLoginEntry.tsx' : 'src/screens/LoginScreen.tsx') };
  }
  // Expo 58's development virtual env independently merges local dotenv files.
  // An explicitly selected environment must keep the launcher's public values.
  if (process.env.EXPO_NO_DOTENV === '1' && moduleName === 'expo/virtual/env') {
    return { type: 'sourceFile', filePath: path.join(__dirname, 'config/explicitClientEnvironment.js') };
  }
  return resolveRequest ? resolveRequest(context, moduleName, platform) : context.resolveRequest(context, moduleName, platform);
};
module.exports = config;
