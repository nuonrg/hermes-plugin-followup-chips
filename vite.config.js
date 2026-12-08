import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'

// Resolve the plugin's `@hermes/plugin-sdk` import to the local stub, so the
// REAL plugin.js file runs unmodified in the demo and in tests.
export default defineConfig({
  resolve: {
    alias: {
      '@hermes/plugin-sdk': fileURLToPath(new URL('./test/sdk-stub.js', import.meta.url)),
    },
  },
  test: {
    environment: 'jsdom',
    include: ['test/**/*.test.jsx'],
  },
})
