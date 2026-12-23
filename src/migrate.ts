import { createPool, migrate } from './db.ts'

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required')
const pool = createPool(process.env.DATABASE_URL)
try {
  await migrate(pool)
  console.log('NightFall schema is ready')
} finally {
  await pool.end()
}
