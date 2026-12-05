import tsParser from '@typescript-eslint/parser';
export default [
  { ignores: ['node_modules/**', 'android/**', 'ios/**', 'dist/**', 'functions/lib/**', '.supabase-cutover/**', 'tests/fixtures/legacy/**'] },
  { files: ['src/**/*.{ts,tsx}', 'App.tsx', 'scripts/*.{js,mjs,cjs}', 'app.config.js', 'metro.config.js', 'config/explicitClientEnvironment.js', 'index.js'],
    languageOptions: { parser: tsParser, ecmaVersion: 'latest', sourceType: 'module', parserOptions: { ecmaFeatures: { jsx: true } } },
    rules: { 'no-debugger': 'error', 'no-dupe-args': 'error', 'no-duplicate-case': 'error', 'no-unreachable': 'error',
      'constructor-super': 'error', 'valid-typeof': 'error', 'use-isnan': 'error', 'no-unsafe-finally': 'error' } },
];
