import { readdir, readFile } from 'node:fs/promises'
import pg, { type PoolClient } from 'pg'
import { supabaseRootCertificate } from './supabase-root.ts'
//подключение к бд 
export function createPool(connectionString: string) {
  const localHosts = ['localhost', '127.0.0.1', '[::1]']
  const url = new URL(connectionString)
  const supabasePooler = url.hostname.endsWith('.pooler.supabase.com')
  if (supabasePooler) {
    for (const key of ['ssl', 'sslmode', 'sslrootcert', 'sslcert', 'sslkey']) url.searchParams.delete(key)
  } else if (!localHosts.includes(url.hostname)) {
    url.searchParams.set('sslmode', 'verify-full')
  }
  return new pg.Pool({
    connectionString: url.toString(),
    ssl: supabasePooler ? { ca: supabaseRootCertificate, rejectUnauthorized: true } : undefined,
    max: 5,
    connectionTimeoutMillis: 4000,
    types: {
      getTypeParser(oid, format) {
        return oid === 1082 && format !== 'binary' ? (value: string) => value : pg.types.getTypeParser(oid, format)
      },
    },
  })
}
//транзакция begin - начало операции, commit - изменения, rollback
export async function transaction<T>(pool: pg.Pool, work: (client: PoolClient) => Promise<T>, timing?: { poolMs: number }) {
  const started = timing && performance.now()
  const client = await pool.connect()
  if (timing && started !== undefined) timing.poolMs = performance.now() - started
  try {
    await client.query('BEGIN')
    const result = await work(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()//возвращение соединения в пул
  }
}
//чтение sql файлов 
export async function migrate(pool: pg.Pool) {
  const directory = new URL('../migrations/', import.meta.url)
  const files = (await readdir(directory)).filter(file => /^\d+_.*\.sql$/.test(file)).sort()
  const scripts = await Promise.all(files.map(file => readFile(new URL(file, directory), 'utf8')))
  await transaction(pool, async client => {
    for (const sql of scripts) await client.query(sql)
  })
}
