import { configDefaults, defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    exclude: [...configDefaults.exclude,'.resq-npm-cache/**','.vercel/**'],
    coverage: {
      provider: 'v8',
      include: [
        'src/{agents,services}/**/*.ts',
        'src/{model,orchestrator,seed,store}.ts',
        'server/**/*.ts',
        'shared/**/*.ts',
      ],
      exclude: ['**/*.test.ts'],
      reporter: ['text','json-summary'],
      reportsDirectory: '.resq-npm-cache/coverage',
    },
  },
})
