import pg, { type PoolClient } from 'pg'

export function createPool(connectionString: string) {
  const localHosts = ['localhost', '127.0.0.1', '[::1]']
  const url = new URL(connectionString)
  if (!localHosts.includes(url.hostname)) url.searchParams.set('sslmode', 'verify-full')
  return new pg.Pool({
    connectionString: url.toString(),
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
