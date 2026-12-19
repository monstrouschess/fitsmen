const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);

// Web design preview only (npm run preview:web). Android builds never take this branch.
const webStubs = { 'expo-notifications': path.join(__dirname, 'tools/web-preview/expo-notifications.js') };
const upstream = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (platform === 'web' && webStubs[moduleName]) return { type: 'sourceFile', filePath: webStubs[moduleName] };
  return upstream ? upstream(context, moduleName, platform) : context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
