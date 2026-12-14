import pg, { type PoolClient } from 'pg'
import { supabaseRootCertificate } from './supabase-root.ts'

export function createPool(connectionString: string) {
  const localHosts = ['localhost', '127.0.0.1', '[::1]']
  const url = new URL(connectionString)
  const supabasePooler = url.hostname.endsWith('.pooler.supabase.com')
  if (supabasePooler) {
    // pg-connection-string would otherwise override the explicit TLS options.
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

export async function transaction<T>(pool: pg.Pool, work: (client: PoolClient) => Promise<T>) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await work(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}
