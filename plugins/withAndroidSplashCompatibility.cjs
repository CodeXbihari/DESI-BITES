const fs = require('node:fs/promises');
const path = require('node:path');
const { withAndroidStyles, XML } = require('@expo/config-plugins');

module.exports = config => withAndroidStyles(config, async config => {
  const theme = config.modResults.resources.style?.find(style => style.$.name === 'Theme.App.SplashScreen');
  const behavior = theme?.item?.find(item => item.$.name === 'android:windowSplashScreenBehavior');
  if (!behavior || config.modRequest.introspect) return config;

  const resources = path.join(config.modRequest.platformProjectRoot, 'app/src/main/res/values-v33');
  await fs.mkdir(resources, { recursive: true });
  await XML.writeXMLAsync({
    path: path.join(resources, 'desii_splash.xml'),
    xml: { resources: { style: [theme] } },
  });
  theme.item = theme.item.filter(item => item !== behavior);
  return config;
});
