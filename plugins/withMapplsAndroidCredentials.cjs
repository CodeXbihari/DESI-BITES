const fs = require('node:fs');
const path = require('node:path');
const { withDangerousMod } = require('@expo/config-plugins');

function installMapplsCredentials({ androidProjectRoot, appId, confPath, olfPath }) {
  if (typeof appId !== 'string' || !/^[A-Za-z0-9_-]+$/.test(appId)) {
    throw new Error('A valid Mappls Android app ID is required when production maps are enabled.');
  }
  const sources = [[confPath, `${appId}.a.conf`], [olfPath, `${appId}.a.olf`]];
  const outputs = sources.map(([source, name]) => {
    if (typeof source !== 'string' || !source || !fs.existsSync(source) || !fs.statSync(source).isFile()) {
      throw new Error(`Missing protected Mappls Android file variable for ${name}.`);
    }
    const contents = fs.readFileSync(source);
    if (!contents.length) throw new Error(`The protected Mappls Android file ${name} is empty.`);
    return [path.join(androidProjectRoot, 'app', name), contents];
  });
  for (const [target, contents] of outputs) {
    if (fs.existsSync(target) && !fs.readFileSync(target).equals(contents)) {
      throw new Error(`Refusing to overwrite a different generated Mappls file: ${path.basename(target)}.`);
    }
  }
  for (const [target, contents] of outputs) {
    if (!fs.existsSync(target)) {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, contents, { mode: 0o600 });
    }
  }
}

module.exports = function withMapplsAndroidCredentials(config) {
  return withDangerousMod(config, ['android', async mod => {
    if (process.env.EXPO_PUBLIC_MAPPLS_ANDROID_ENABLED !== '1') return mod;
    installMapplsCredentials({
      androidProjectRoot: mod.modRequest.platformProjectRoot,
      appId: process.env.MAPPLS_ANDROID_APP_ID,
      confPath: process.env.MAPPLS_ANDROID_CONF,
      olfPath: process.env.MAPPLS_ANDROID_OLF,
    });
    return mod;
  }]);
};
module.exports.installMapplsCredentials = installMapplsCredentials;
