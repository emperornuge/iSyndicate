// appId / appName are final (iSyndicate). Renaming later = one-line change
// here + new store records on both platforms.
const config = {
  appId: 'com.isyndicate.game',
  appName: 'iSyndicate',
  webDir: 'client/dist',
  ios: {
    // Keep the web content opaque to ATS exceptions: all API traffic is https.
    limitsNavigationsToAppBoundDomains: true,
  },
};

module.exports = config;
