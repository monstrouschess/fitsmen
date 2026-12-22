// Babel for Expo, plus the worklets plugin. The camera's frame processor (react-native-vision-camera +
// react-native-mediapipe-posedetection) is a 'worklet': this plugin turns it into code the camera thread can run.
// Without it the first camera frame threw "Compiling JS failed: invalid empty parentheses" and closed the app (found 2026-12-22).
module.exports = function (api) {
  api.cache(true);
  return {
    // babel-preset-expo comes with the expo package (not installed separately), so resolve it from there.
    presets: [require.resolve('babel-preset-expo', { paths: [require.resolve('expo/package.json')] })],
    plugins: [['react-native-worklets-core/plugin']],
  };
};
