// Flat config: TypeScript + React hooks, with the platform's rules (SDK imports through public
// subpaths, no identity headers, no raw storage, no unsafe HTML, API route templates).
import platform from '@bcbp-solutions-fzc-llc/eslint-plugin'
import reactHooks from 'eslint-plugin-react-hooks'
import globals from 'globals'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  { ignores: ['dist', 'coverage', 'node_modules'] },
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: { ...reactHooks.configs.recommended.rules },
  },
  { files: ['src/**/*.{ts,tsx}'], ...platform.configs.recommended },
  {
    // LLD §4.2: an operator has no session context, tenant, workspace switch or tenant flags.
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: '@bcbp-solutions-fzc-llc/frontend-sdk/react', importNames: ['useSessionContext', 'useReadOnly', 'useFeatureFlag', 'useRefreshSessionContext', 'useSwitchWorkspace'], message: 'The operator console has no session context, tenant or tenant flags (LLD §4.2).' },
            { name: '@bcbp-solutions-fzc-llc/frontend-sdk/nav', message: 'Move inside the console with the remote\'s own router (LLD §4.2 rule 3). Leaving it is src/infrastructure/federation only.' },
          ],
        },
      ],
    },
  },
  {
    // The one place that may leave the console: the move to a tenant's Commercial pages (LLD §4.2 rule 3).
    files: ['src/infrastructure/federation/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: '@bcbp-solutions-fzc-llc/frontend-sdk/react', importNames: ['useSessionContext', 'useReadOnly', 'useFeatureFlag', 'useRefreshSessionContext', 'useSwitchWorkspace'], message: 'The operator console has no session context, tenant or tenant flags (LLD §4.2).' },
          ],
        },
      ],
    },
  },
  {
    files: ['**/*.{js,mjs}', '.github/**/*.{js,mjs}', 'scripts/**/*.mjs'],
    languageOptions: { globals: globals.node },
  },
  {
    // Tests drive the real browser APIs the SDK wraps (storage, DOM) to set up fixtures.
    files: ['test/**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: { '@typescript-eslint/no-explicit-any': 'off' },
  },
)
