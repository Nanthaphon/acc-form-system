import { configDefaults, defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test-setup.ts'],
    // Another chat's working copy (.claude/worktrees/…) holds a whole second set
    // of these tests: run alongside, they doubled the count, ran code that is
    // not this checkout's, and failed on their own timing.
    exclude: [...configDefaults.exclude, '.claude/**'],
  },
})
