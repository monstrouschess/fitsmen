// ESLint with Expo's recommended rules. Server functions (Deno), tests and tools are checked by tsx/Deno instead.
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  // React Native <Text> renders apostrophes and quotes literally; the HTML-escaping rule does not apply.
  { rules: { 'react/no-unescaped-entities': 'off' } },
  { ignores: ['dist/*', 'android/*', 'ios/*', 'supabase/functions/**', 'scripts/**', 'tools/**', 'node_modules/**'] },
]);
