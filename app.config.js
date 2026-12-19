// Design preview only. FITSMEN ships on Android only; this adds the web target
// solely when FITSMEN_WEB_PREVIEW=1 so screens can be screenshotted in a browser
// during development. Camera counting, notifications and speech do not work there.
module.exports = ({ config }) =>
  process.env.FITSMEN_WEB_PREVIEW === '1'
    ? { ...config, platforms: [...(config.platforms || []), 'web'] }
    : config;
