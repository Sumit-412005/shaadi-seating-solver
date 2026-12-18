import { defineConfig } from 'vitest/config';

/** Only with a running DynamoDB Local (`npm run test:dynamodb-local`). Without the endpoint there is no such project, so the script fails instead of passing without a test. */
const dynamoDbLocal = process.env.DYNAMODB_LOCAL_ENDPOINT
  ? [{ test: { name: 'dynamodb-local', include: ['packages/persistence/test/integration/**/*.test.js'], environment: 'node', testTimeout: 60_000 } }]
  : [];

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
      {
        test: {
          name: 'optimizer',
          include: ['packages/optimizer/test/**/*.test.js'],
          environment: 'node',
          testTimeout: 60_000,
        },
      },
      {
        test: {
          name: 'persistence',
          include: ['packages/persistence/test/**/*.test.js'],
          exclude: ['packages/persistence/test/integration/**'],
          environment: 'node',
          testTimeout: 60_000,
        },
      },
      {
        test: {
          name: 'backend',
          include: ['packages/backend/test/**/*.test.js'],
          environment: 'node',
          testTimeout: 60_000,
        },
      },
      ...dynamoDbLocal,
    ],
  },
});
