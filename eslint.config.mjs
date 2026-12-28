// @ts-check
import eslint from '@eslint/js';
import boundaries from 'eslint-plugin-boundaries';
import prettier from 'eslint-plugin-prettier/recommended';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const same = '{{ from.element.captured.module }}';
const ownFile = '{{ from.file.captured.module }}';
const layer = (...layers) => ({
  element: { type: 'layer', captured: { module: same, layer: layers } },
});
const ownLayers = { element: { type: 'layer', captured: { module: ownFile } } };
const shared = (...layers) => ({
  element: { type: 'shared', captured: { layer: layers } },
});
const from = (l) => ({ element: { type: 'layer', captured: { layer: l } } });
const fromShared = (l) => ({
  element: { type: 'shared', captured: { layer: l } },
});
const api = { file: { categories: 'module-api' } };
const POLICIES = [
  { from: from('domain'), allow: { to: [layer('domain'), shared('domain')] } },
  {
    from: from('application'),
    allow: {
      to: [
        layer('application', 'domain'),
        shared('domain', 'application', 'utils'),
        api,
      ],
    },
  },
  {
    from: from('infrastructure'),
    allow: {
      to: [
        layer('infrastructure', 'application', 'domain'),
        shared('domain', 'application', 'infrastructure', 'utils'),
        { element: { type: 'generated' } },
      ],
    },
  },
  {
    from: from('integration'),
    allow: {
      to: [
        layer('integration', 'application', 'domain'),
        shared('domain', 'application', 'utils'),
        api,
      ],
    },
  },
  {
    from: from('presentation'),
    allow: {
      to: [
        layer('presentation', 'application', 'domain'),
        shared('domain', 'application', 'presentation', 'utils'),
      ],
    },
  },
  {
    from: { file: { categories: 'module-root' } },
    allow: { to: [ownLayers, shared('*'), api] },
  },
  {
    from: { file: { categories: 'module-api' } },
    allow: {
      to: [
        {
          element: {
            type: 'layer',
            captured: { module: ownFile, layer: ['application', 'domain'] },
          },
        },
        { file: { categories: 'module-root', captured: { module: ownFile } } },
      ],
    },
  },
  {
    from: { file: { categories: 'app' } },
    allow: { to: [api, shared('*'), { file: { categories: 'app' } }] },
  },
  { from: fromShared('domain'), allow: { to: shared('domain') } },
  { from: fromShared('utils'), allow: { to: shared('utils') } },
  {
    from: fromShared('application'),
    allow: { to: shared('domain', 'application', 'utils') },
  },
  {
    from: fromShared('infrastructure'),
    allow: {
      to: [
        shared('domain', 'application', 'infrastructure', 'utils'),
        { element: { type: 'generated' } },
      ],
    },
  },
  {
    from: fromShared('presentation'),
    allow: { to: shared('domain', 'application', 'presentation', 'utils') },
  },
];

export default tseslint.config(
  { ignores: ['eslint.config.mjs', 'src/generated/**', 'dist/**'] },
  eslint.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  prettier,
  {
    languageOptions: {
      globals: { ...globals.node, ...globals.jest },
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    files: ['src/**/*.ts'],
    ignores: ['src/**/*.spec.ts'],
    plugins: { boundaries },
    settings: {
      'boundaries/files': [
        {
          category: 'module-api',
          pattern: 'src/modules/*/index.ts',
          capture: ['module'],
        },
        {
          category: 'module-root',
          pattern: 'src/modules/*/*.module.ts',
          capture: ['module'],
        },
        { category: 'app', pattern: 'src/*.ts' },
      ],
      'import/resolver': {
        typescript: true,
        node: { extensions: ['.ts', '.js'] },
      },
      'boundaries/elements': [
        {
          type: 'layer',
          pattern: 'src/modules/*/*',
          capture: ['module', 'layer'],
        },
        { type: 'shared', pattern: 'src/shared/*', capture: ['layer'] },
        { type: 'generated', pattern: 'src/generated' },
      ],
    },
    rules: {
      'boundaries/no-unknown-files': 'error',
      'boundaries/dependencies': [
        'error',
        { default: 'disallow', policies: POLICIES },
      ],
    },
  },
  {
    files: ['src/modules/*/domain/**/*.ts', 'src/shared/domain/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [{ regex: '^[^.]', message: 'domain é TypeScript puro.' }],
        },
      ],
    },
  },
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_' },
      ],
    },
  },
);
