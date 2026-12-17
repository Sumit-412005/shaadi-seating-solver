import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'domain',
          include: ['packages/domain/test/**/*.test.js'],
          environment: 'node',
        },
      },
      {
        test: {
          name: 'validator',
          include: ['packages/validator/test/**/*.test.js'],
          environment: 'node',
        },
      },
    ],
  },
});
