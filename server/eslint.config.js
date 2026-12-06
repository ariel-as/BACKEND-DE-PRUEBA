import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['node_modules', 'prisma/migrations', 'coverage'] },
  js.configs.recommended,
  { rules: { 'no-empty': ['error', { allowEmptyCatch: true }] } },
  {
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: 'module',
      globals: { ...globals.node },
    },
  },
];
