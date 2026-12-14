import { readFile } from 'node:fs/promises'
import { createPool, transaction } from './db.ts'

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required')
const pool = createPool(process.env.DATABASE_URL)
try {
  const sql = await readFile(new URL('../migrations/001_initial.sql', import.meta.url), 'utf8')
  await transaction(pool, async client => { await client.query(sql) })
  console.log('NightFall schema is ready')
} finally {
  await pool.end()
}
