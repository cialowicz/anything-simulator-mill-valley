// Lint for bugs only: no style rules (formatting is by hand; see CLAUDE.md). The TypeScript
// rules read types, so they see promises nobody waits on and switches that miss a case.
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

const bugs = {
  'no-compare-neg-zero': 'error',
  'no-cond-assign': ['error', 'except-parens'],
  'no-constant-binary-expression': 'error',
  'no-dupe-else-if': 'error',
  'no-dupe-keys': 'error',
  'no-duplicate-case': 'error',
  'no-loss-of-precision': 'error',
  'no-self-assign': 'error',
  'no-self-compare': 'error',
  'no-sparse-arrays': 'error',
  'no-unreachable': 'error',
  'no-unsafe-finally': 'error',
  'no-unsafe-negation': 'error',
  'use-isnan': 'error',
  'valid-typeof': 'error',
  eqeqeq: ['error', 'always', { null: 'ignore' }],
};

export default defineConfig(
  { ignores: ['dist/**', 'public/**', 'node_modules/**', 'test-results/**', '.cache/**', 'docs/**', 'playwright*-tmp.config.ts', 'playwright.*.config.ts', '.*-dist/**'] },
  { files: ['**/*.{js,mjs}'], rules: bugs },
  {
    files: ['**/*.ts'],
    languageOptions: { parser: tseslint.parser, parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    plugins: { '@typescript-eslint': tseslint.plugin },
    rules: {
      ...bugs,
      '@typescript-eslint/await-thenable': 'error',
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': ['error', { checksVoidReturn: { arguments: false, attributes: false } }],
      '@typescript-eslint/only-throw-error': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': ['error', { considerDefaultExhaustiveForUnions: true }],
    },
  },
  {
    // What's drawn and heard comes from shared state and the shared clock, the same on every
    // device (docs/object-model-design.md): a random choice here would differ between players.
    // A purely local touch (a flame's flicker, rain) says why on the line before.
    files: ['src/engine/**/*.ts', 'src/audio/**/*.ts'],
    rules: {
      'no-restricted-properties': ['error', { object: 'Math', property: 'random', message: 'Pick from the object\'s key and the shared clock (src/net/objects.ts), so every device agrees.' }],
    },
  },
);
