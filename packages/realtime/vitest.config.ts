import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['test/**/*.test.ts'],
    // Node 25 and later has its own localStorage, which is undefined by default
    // and hides the one from jsdom.
    poolOptions: { forks: { execArgv: ['--no-experimental-webstorage'] } },
  },
})
