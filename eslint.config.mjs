// One flat config for the whole workspace: TS correctness rules + React hooks rules for the Next.js apps.
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

export default tseslint.config(
  { ignores: ['**/node_modules/**', '**/.next/**', '**/dist/**', '**/next-env.d.ts', 'packages/contracts/openapi/**', 'docs/**'] },
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none', ignoreRestSiblings: true }],
    },
  },
  {
    files: ['apps/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    // The two classic rules, at the levels `recommended` had in eslint-plugin-react-hooks 5. From version 6 on,
    // `recommended` also turns on the React Compiler rules (set-state-in-effect, refs, purity, ...) as errors: 12 places
    // in the three apps fail them, and because `next build` runs ESLint, every build and deploy failed with them.
    // Adopt those rules app by app (CHECKLIST.md), not through a dependency bump.
    rules: { 'react-hooks/rules-of-hooks': 'error', 'react-hooks/exhaustive-deps': 'warn' },
  },
);
