const fs = require('fs');
const plist = require('@expo/plist').default;

module.exports = ({ config }) => {
  if (process.env.EXPO_PUBLIC_STAGING_DEMO_AUTH === '1' &&
    (process.env.EXPO_PUBLIC_DESII_ENVIRONMENT !== 'staging' ||
      process.env.EXPO_PUBLIC_SUPABASE_URL !== 'https://wfjsjsmbesykvvbcsqft.supabase.co' ||
      process.env.DESII_BUILD_TARGET !== 'stage1')) {
    throw new Error('Demo authentication requires the isolated staging application.');
  }
  if (process.env.NODE_ENV === 'production') {
    // Demo credentials must never enter a Metro production environment.
    delete process.env.EXPO_PUBLIC_ADMIN_DEMO_PHONE;
    delete process.env.EXPO_PUBLIC_ADMIN_DEMO_OTP;
    if (process.env.EXPO_PUBLIC_AUTH_MODE === 'mock'
      || process.env.EXPO_PUBLIC_ADMIN_PREVIEW === '1'
      || process.env.EXPO_PUBLIC_ADMIN_DEMO_ENABLED === '1') {
      throw new Error('Production export cannot use local state instead of a verified production backend.');
    }
  }
  const target = process.env.DESII_BUILD_TARGET;
  if (target && !['stage1', 'production', 'web-production'].includes(target)) throw new Error('Unknown DESII_BUILD_TARGET.');
  const stage1 = target === 'stage1';
  const production = target === 'production';
  const webProduction = target === 'web-production';
  const iosProduction = production && process.env.EAS_BUILD_PLATFORM === 'ios';
  if (stage1 && (process.env.EXPO_PUBLIC_AUTH_MODE === 'mock' || process.env.EXPO_PUBLIC_ADMIN_PREVIEW === '1')) {
    throw new Error('Stage 1 cannot use mock authentication or the admin preview.');
  }
  const androidConfig = process.env.GOOGLE_SERVICES_JSON || './google-services.json';
  const iosConfig = process.env.GOOGLE_SERVICE_INFO_PLIST || './GoogleService-Info.plist';
  const hasAndroid = fs.existsSync(androidConfig);
  const hasIos = fs.existsSync(iosConfig);
  const androidApiKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_API_KEY;
  if (production || webProduction) {
    if (!process.env.EXPO_PUBLIC_DESII_SHOP_ID || process.env.EXPO_PUBLIC_DESII_SHOP_ID === 'demo-desi-bites') throw new Error('Production builds require the owner-provisioned EXPO_PUBLIC_DESII_SHOP_ID.');
  }
  if (webProduction) {
    const requiredWebConfig = ['EXPO_PUBLIC_FIREBASE_API_KEY', 'EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN', 'EXPO_PUBLIC_FIREBASE_APP_ID', 'EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID', 'EXPO_PUBLIC_FIREBASE_VAPID_KEY', 'EXPO_PUBLIC_GOOGLE_MAPS_WEB_API_KEY'];
    const missing = requiredWebConfig.filter(name => !process.env[name]);
    if (missing.length) throw new Error(`Production builds require configured public web values: ${missing.join(', ')}.`);
    if (process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID !== 'desi-bytes-dbc89') throw new Error('Production web builds require EXPO_PUBLIC_FIREBASE_PROJECT_ID=desi-bytes-dbc89.');
  }
  if (iosProduction) {
    if (!hasIos) throw new Error('Production iOS builds require the registered GoogleService-Info.plist file.');
    const nativeFirebase = plist.parse(fs.readFileSync(iosConfig, 'utf8'));
    if (nativeFirebase.PROJECT_ID !== 'desi-bytes-dbc89'
      || nativeFirebase.BUNDLE_ID !== config.ios?.bundleIdentifier
      || typeof nativeFirebase.GOOGLE_APP_ID !== 'string' || !nativeFirebase.GOOGLE_APP_ID.trim()) {
      throw new Error('GoogleService-Info.plist must match the production Firebase project and iOS bundle identifier.');
    }
  }
  if (production && !iosProduction) {
    if (!hasAndroid) throw new Error('Production Android builds require the registered google-services.json file.');
    const nativeFirebase = JSON.parse(fs.readFileSync(androidConfig, 'utf8'));
    if (nativeFirebase.project_info?.project_id !== 'desi-bytes-dbc89') throw new Error('google-services.json must belong to the configured Desi Bytes production project.');
    // Android navigation and embedded maps use Mappls. Google Maps is used only
    // for web links, so a Google Android key must not block Android builds.
  }
  if ((production || webProduction) && (process.env.EXPO_PUBLIC_AUTH_MODE === 'mock' || process.env.EXPO_PUBLIC_ADMIN_PREVIEW === '1')) {
    throw new Error('Production builds cannot include mock authentication or the Admin preview.');
  }
  if (production || webProduction) {
    const requiredSupabase = ['EXPO_PUBLIC_DESII_ENVIRONMENT', 'EXPO_PUBLIC_AUTH_MODE', 'EXPO_PUBLIC_DESII_BACKEND',
      'EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY'];
    const missing = requiredSupabase.filter(name => !process.env[name]);
    if (missing.length) throw new Error(`Production builds require configured Supabase values: ${missing.join(', ')}.`);
    if (process.env.EXPO_PUBLIC_DESII_ENVIRONMENT !== 'production'
      || process.env.EXPO_PUBLIC_AUTH_MODE !== 'supabase'
      || process.env.EXPO_PUBLIC_DESII_BACKEND !== 'supabase'
      || process.env.EXPO_PUBLIC_SUPABASE_URL !== 'https://cxqulxxpaorglpwowaoq.supabase.co'
      || !process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY.startsWith('sb_publishable_')) {
      throw new Error('Production builds require the production Supabase URL, publishable key, and Supabase Auth mode.');
    }
    if (process.env.EXPO_PUBLIC_SUPABASE_AUTH_SCHEMA_READY !== '1') {
      throw new Error('Production build is blocked until the Supabase email identity migration and RLS acceptance checks pass.');
    }
  }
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
    android: {
      ...config.android,
      ...(stage1 ? { package: 'com.desi.app.stage1' } : {}),
      ...(hasAndroid ? { permissions: [...new Set([...(config.android?.permissions || []), 'POST_NOTIFICATIONS'])] } : {}),
      ...(hasAndroid ? { googleServicesFile: androidConfig } : {}),
      ...(androidApiKey ? { config: { ...config.android?.config, googleMaps: { ...config.android?.config?.googleMaps, apiKey: androidApiKey } } } : {}),
    },
    plugins: [
      './plugins/withAndroidSplashCompatibility.cjs',
      ...(config.plugins || []),
      ...((hasAndroid || hasIos) ? [
        '@react-native-firebase/app',
        '@react-native-firebase/messaging',
      ] : []),
      ['expo-build-properties', {
        android: { kotlinVersion: '2.4.20',
          // WorkManager and Notifee instantiate their Room databases by reflection.
          extraProguardRules: [
            '-keep class androidx.work.impl.WorkDatabase { public <init>(); }',
            '-keep class androidx.work.impl.WorkDatabase_Impl { public <init>(); }',
            '-keep class app.notifee.core.database.NotifeeCoreDatabase { public <init>(); }',
            '-keep class app.notifee.core.database.NotifeeCoreDatabase_Impl { public <init>(); }',
          ].join('\n'),
          ...(process.env.EXPO_PUBLIC_MAPPLS_ANDROID_ENABLED === '1' ? { extraMavenRepos: ['https://maven.mappls.com/repository/mappls/'] } : {}) },
        ios: { useFrameworks: 'dynamic' },
      }],
      './plugins/withStage1Android.cjs',
      './plugins/withMapplsAndroidCredentials.cjs',
      ['expo-location', {
        locationWhenInUsePermission: 'Use your location to suggest a delivery address when you ask, or share it during an active order.',
        isAndroidBackgroundLocationEnabled: process.env.EXPO_PUBLIC_DESII_BACKGROUND_TRACKING_ENABLED === '1',
        isAndroidForegroundServiceEnabled: process.env.EXPO_PUBLIC_DESII_BACKGROUND_TRACKING_ENABLED === '1',
        isIosBackgroundLocationEnabled: false,
      }],
    ],
  };
};
