import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

const STORAGE_BAN = {
  group: [
    'firebase/storage',
    '@firebase/storage',
    'firebase-admin/storage',
    '@google-cloud/storage',
  ],
  message:
    'Firebase Storage is not used in this application. Images go through the provider adapter in src/lib/images (Master Prompt §9).',
};
const ADMIN_SDK_BAN = {
  group: ['firebase-admin', 'firebase-admin/*'],
  message:
    'The Admin SDK bypasses Security Rules. Import it only from src/lib/firebase/admin.ts and go through the guarded services.',
};

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([
    '.next/**',
    'out/**',
    'coverage/**',
    'next-env.d.ts',
    'firebase/legacy/**',
    'node_modules/**',
  ]),
  {
    // Type-aware rules for application code: forgotten `await`s are security bugs in an authorisation layer.
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': [
        'error',
        { checksVoidReturn: { attributes: false } },
      ],
      '@typescript-eslint/await-thenable': 'error',
    },
  },
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
      ],
      'no-console': ['error', { allow: ['warn', 'error'] }],
      'no-restricted-imports': ['error', { patterns: [STORAGE_BAN, ADMIN_SDK_BAN] }],
      'react/no-danger': 'error',
    },
  },
  {
    // The single module allowed to import the Admin SDK.
    files: ['src/lib/firebase/admin.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [STORAGE_BAN] }] },
  },
  {
    // One-off porting scripts run in Node against the legacy folder.
    files: ['scripts/**/*.mjs'],
    rules: { 'no-console': 'off' },
  },
]);
