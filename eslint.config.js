import js from '@eslint/js'
import tseslint from 'typescript-eslint'
export default tseslint.config(
  {ignores:['dist/**','node_modules/**','.resq-npm-cache/**','Microsoft/**']},
  {files:['src/**/*.{ts,tsx}','server/**/*.ts','shared/**/*.ts','api/**/*.ts'],extends:[js.configs.recommended,...tseslint.configs.recommended]},
)
