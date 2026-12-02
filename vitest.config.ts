import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    projects: [
      {
        // Serverless API + shared library tests run in plain Node.
        plugins: [react()],
        test: {
          name: 'api',
          environment: 'node',
          include: ['tests/api/**/*.test.ts'],
          setupFiles: ['tests/setup.ts'],
        },
      },
      {
        // React component and browser-utility tests run against jsdom.
        plugins: [react()],
        test: {
          name: 'ui',
          environment: 'jsdom',
          include: ['tests/ui/**/*.test.{ts,tsx}'],
          setupFiles: ['tests/setup.ts'],
        },
      },
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary', 'lcov', 'html'],
      reportsDirectory: 'reports/coverage',
      include: ['src/lib/**/*.ts', 'api/_lib/**/*.js', 'api/catalog.js', 'api/video.js', 'api/feed.js', 'api/playlists.js'],
      exclude: ['**/*.d.ts', 'src/lib/flock-core.js'],
    },
    restoreMocks: true,
    reporters: ['default', 'json'],
    outputFile: { json: 'reports/vitest-results.json' },
  },
});
