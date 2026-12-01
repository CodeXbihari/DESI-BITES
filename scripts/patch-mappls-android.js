const fs = require('node:fs');
const path = require('node:path');

// Mappls 2.0.3 references a ProGuard preset removed by Android Gradle Plugin 9.
const gradleFile = path.join(
  path.dirname(require.resolve('mappls-map-react-native/package.json')),
  'android', 'build.gradle',
);
const legacy = "getDefaultProguardFile('proguard-android.txt')";
const current = "getDefaultProguardFile('proguard-android-optimize.txt')";
const source = fs.readFileSync(gradleFile, 'utf8');
if (source.includes(legacy)) {
  fs.writeFileSync(gradleFile, source.replace(legacy, current));
}
