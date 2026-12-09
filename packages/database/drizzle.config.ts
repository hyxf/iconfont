import { defineConfig } from 'drizzle-kit'
import { config } from '@svghub/database/config'

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './src/db/migrations',
  dialect: 'sqlite',
  dbCredentials: {
    url: config.database,
  },
})
