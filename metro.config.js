const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);

// Web design preview only (npm run preview:web). Android builds never take this branch.
const webStubs = { 'expo-notifications': path.join(__dirname, 'tools/web-preview/expo-notifications.js'), 'react-native-view-shot': path.join(__dirname, 'tools/web-preview/view-shot.js') };
const upstream = config.resolver.resolveRequest;
// FITSMEN_PREVIEW_FRIENDS=1 swaps in a fake session and demo friends so account-only screens can be looked at.
const friendsDemo = process.env.FITSMEN_PREVIEW_FRIENDS === '1';
const demoSwaps = { [path.join('src', 'lib', 'supabase.ts')]: path.join(__dirname, 'tools/web-preview/supabase.ts'), [path.join('src', 'lib', 'friendsApi.ts')]: path.join(__dirname, 'tools/web-preview/friendsApi.ts'), [path.join('src', 'lib', 'chatApi.ts')]: path.join(__dirname, 'tools/web-preview/chatApi.ts') };
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (platform === 'web' && webStubs[moduleName]) return { type: 'sourceFile', filePath: webStubs[moduleName] };
  const res = upstream ? upstream(context, moduleName, platform) : context.resolveRequest(context, moduleName, platform);
  if (platform === 'web' && friendsDemo && res && res.type === 'sourceFile') {
    const hit = Object.keys(demoSwaps).find((k) => res.filePath.endsWith(k) && !context.originModulePath.includes('web-preview'));
    if (hit) return { type: 'sourceFile', filePath: demoSwaps[hit] };
  }
  return res;
};

module.exports = config;
