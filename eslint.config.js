import globals from 'globals'
import pluginJs from '@eslint/js'
import tsParser from '@typescript-eslint/parser'
import pluginVue from 'eslint-plugin-vue'

export default [
  { ignores: ['dist/**', 'dist-ssr/**', 'local-preview/**'] },
  pluginJs.configs.recommended,
  ...pluginVue.configs['flat/essential'],
  {
    files: ['src/**/*', 'local/**/*', 'tests/**/*'],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['public/sw.js'],
    languageOptions: { globals: globals.serviceworker },
  },
  {
    files: ['*.config.*', 'local/**/*', 'tests/**/*', 'scripts/**/*'],
    languageOptions: { globals: globals.node },
  },
  {
    // The strict TypeScript checks in npm run lint understand type-only names
    // and declarations. Keep the corresponding JS rules for JavaScript files.
    files: ['**/*.ts', '**/*.vue'],
    rules: { 'no-undef': 'off', 'no-unused-vars': 'off' },
  },
  {
    files: ['**/*.ts'],
    languageOptions: { parser: tsParser },
  },
  {
    files: ['**/*.vue'],
    languageOptions: { parserOptions: { parser: tsParser } },
  },
]
