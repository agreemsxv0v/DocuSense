import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

// The accuracy check: real questions to the real model. It costs a few Gemini calls, so it is
// not part of npm test. Run it with: npm run eval
export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    environment: 'node',
    include: ['eval/**/*.eval.ts'],
    setupFiles: ['eval/setup.ts'],
    testTimeout: 240_000,
    hookTimeout: 900_000,
    fileParallelism: false,
  },
})
