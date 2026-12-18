import js from '@eslint/js';
import globals from 'globals';

const REACT_AND_VITE_IMPORTS = ['react', 'react-dom', 'react/*', 'react-dom/*', 'vite'];
const AWS_SDK_IMPORTS = ['@aws-sdk/*'];
const AMPLIFY_ALL_IMPORTS = ['aws-amplify', 'aws-amplify/*'];

/** fast-check 5 returns promises, also for synchronous properties. Un-awaited, a test passes whatever its property finds. */
const AWAIT_FAST_CHECK = [
  {
    selector: ':not(AwaitExpression) > CallExpression[callee.object.name="fc"][callee.property.name=/^(assert|sample|statistics)$/]',
    message: 'fast-check 5 returns a promise, also for synchronous properties: write `await fc.assert(...)` in an async test.',
  },
  {
    selector: 'ImportDeclaration[source.value="fast-check"] > :not(Literal, ImportNamespaceSpecifier[local.name="fc"])',
    message: "Write `import * as fc from 'fast-check'`, so that the rule above finds every un-awaited `fc.assert`.",
  },
];

export default [
  {
    ignores: ['node_modules/**', 'coverage/**', 'dist/**', '.aws-sam/**'],
  },
  {
    files: ['**/*.{js,jsx}'],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: 'module',
      globals: {
        ...globals.es2024,
        ...globals.node,
      },
    },
    rules: {
      ...js.configs.recommended.rules,
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      eqeqeq: ['error', 'always'],
      'no-var': 'error',
      'prefer-const': 'error',
      'no-restricted-syntax': ['error', ...AWAIT_FAST_CHECK],
    },
  },
  {
    files: ['packages/domain/src/**/*.js'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                ...REACT_AND_VITE_IMPORTS,
                ...AWS_SDK_IMPORTS,
                ...AMPLIFY_ALL_IMPORTS,
                '@shaadi/*',
                'node:*',
                '**/packages/validator/**',
                '**/packages/optimizer/**',
                '**/packages/persistence/**',
                '**/packages/backend/**',
                '**/apps/**',
              ],
              message:
                'packages/domain must remain pure standard JS with zero dependencies on React, Vite, AWS, Node built-ins, or other workspace packages.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['packages/domain/test/**/*.js'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                ...REACT_AND_VITE_IMPORTS,
                ...AWS_SDK_IMPORTS,
                ...AMPLIFY_ALL_IMPORTS,
                '@shaadi/validator',
                '@shaadi/optimizer',
                '@shaadi/persistence',
                '@shaadi/backend',
                '@shaadi/web',
              ],
              message: 'packages/domain tests may only depend on packages/domain and test utilities.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['packages/validator/**/*.js'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                ...REACT_AND_VITE_IMPORTS,
                ...AWS_SDK_IMPORTS,
                ...AMPLIFY_ALL_IMPORTS,
                '@shaadi/optimizer',
                '@shaadi/persistence',
                '@shaadi/backend',
                '@shaadi/web',
                '**/packages/optimizer/**',
                '**/packages/persistence/**',
                '**/packages/backend/**',
                '**/apps/**',
              ],
              message:
                'packages/validator may only import @shaadi/domain (never React, Vite, AWS SDK, optimizer, persistence, backend, or web).',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['packages/optimizer/**/*.js'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                ...REACT_AND_VITE_IMPORTS,
                ...AWS_SDK_IMPORTS,
                ...AMPLIFY_ALL_IMPORTS,
                '@shaadi/persistence',
                '@shaadi/backend',
                '@shaadi/web',
                '**/packages/persistence/**',
                '**/packages/backend/**',
                '**/apps/**',
              ],
              message:
                'packages/optimizer may only import @shaadi/domain and @shaadi/validator (never React, Vite, AWS SDK, persistence, backend, or web).',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['packages/persistence/**/*.js'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                ...REACT_AND_VITE_IMPORTS,
                ...AMPLIFY_ALL_IMPORTS,
                '@shaadi/validator',
                '@shaadi/optimizer',
                '@shaadi/backend',
                '@shaadi/web',
                '**/packages/validator/**',
                '**/packages/optimizer/**',
                '**/packages/backend/**',
                '**/apps/**',
              ],
              message:
                'packages/persistence may only import @shaadi/domain and @aws-sdk/* DynamoDB packages.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['packages/backend/**/*.js'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                ...REACT_AND_VITE_IMPORTS,
                ...AMPLIFY_ALL_IMPORTS,
                '@shaadi/web',
                '**/apps/**',
              ],
              message: 'packages/backend must never import React, Vite, Amplify, or apps/web.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['apps/web/**/*.{js,jsx}'],
    languageOptions: {
      globals: {
        ...globals.es2024,
        ...globals.browser,
      },
    },
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'aws-amplify',
              message:
                'apps/web may import aws-amplify/auth only (never the root aws-amplify barrel).',
            },
          ],
          patterns: [
            {
              group: [
                ...AWS_SDK_IMPORTS,
                '@shaadi/optimizer',
                '@shaadi/persistence',
                '@shaadi/backend',
                '**/packages/optimizer/**',
                '**/packages/persistence/**',
                '**/packages/backend/**',
              ],
              message:
                'apps/web may import @shaadi/domain, @shaadi/validator, and aws-amplify/auth only (never @aws-sdk/*, optimizer, persistence, or backend).',
            },
            {
              regex: '^aws-amplify/(?!auth$).+',
              message:
                'apps/web may import aws-amplify/auth only (other aws-amplify subpaths are restricted).',
            },
          ],
        },
      ],
    },
  },
];
