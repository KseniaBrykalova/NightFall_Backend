import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import type { AddressInfo } from 'node:net'
import { test } from 'node:test'
import { buildApp } from '../src/create-app.ts'
import { createPool, migrate } from '../src/db.ts'
import { occurrence, todayInMoscow } from '../src/schedule.ts'

const site = 'https://nightfall-frontend.vercel.app'
const validDraft = {
  service: 'Иви', amountRub: 399, nextChargeDate: null,
  period: { count: 1, unit: 'month' }, category: 'Фильмы',
}
const databaseUrl = process.env.TEST_DATABASE_URL

test('API follows the NightFall contract on PostgreSQL', async t => {
  assert.ok(databaseUrl, 'Set TEST_DATABASE_URL to a dedicated test database')
  const pool = createPool(databaseUrl)
  await migrate(pool)
  let draft: unknown = validDraft
  let upstreamStatus = 200
  const app = buildApp({
    pool, sessionSecret: 'local-test-secret-only-not-for-production',
    frontendOrigin: site, aiOrigin: 'https://nightfall-ai.example',
    fetchAi: async (url, options) => {
      assert.equal(url, 'https://nightfall-ai.example/api/subscriptions/parse')
      assert.deepEqual(JSON.parse(String(options?.body)), { text: 'Иви 399 рублей каждый месяц' })
      return Response.json(draft, { status: upstreamStatus, headers: { 'Retry-After': '11' } })
    },
  })
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port
  const login = 'test-' + randomUUID().slice(0, 12)
  t.after(async () => {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
    await pool.query('DELETE FROM users WHERE login IN ($1, $2)', [login, login + '-2'])
    await pool.end()
  })

  function browser() {
    let cookie = ''
    async function request(path: string, method = 'GET', body?: unknown, token?: string, origin = site) {
      const headers = new Headers({ Cookie: cookie, Origin: origin })
      if (token) headers.set('X-CSRFToken', token)
      if (body !== undefined) headers.set('Content-Type', 'application/json')
      const response = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
      const setCookie = response.headers.get('set-cookie')
      if (setCookie) cookie = setCookie.split(';')[0]
      return response
    }
    async function csrf() {
      const response = await request('/api/auth/csrf/')
      assert.equal(response.status, 200)
      return (await response.json()).csrfToken as string
    }
    return { request, csrf, cookie: () => cookie, async write(path: string, method: string, body?: unknown) {
      return request(path, method, body, await csrf())
    } }
  }

  const client = browser()
  const register = { login, email: login + '@example.org', name: 'Ксения', password: 'Nightfall123' }
  assert.equal((await client.request('/api/auth/me/')).status, 401)
  const health = await client.request('/health/')
  assert.deepEqual(await health.json(), { status: 'ok' })
  const token = await client.csrf()
  const anonymousCookie = client.cookie()
  assert.equal((await client.request('/api/auth/register/', 'POST', register, token, 'https://other.example')).status, 403)
  const registered = await client.request('/api/auth/register/', 'POST', register, token)
  assert.equal(registered.status, 201)
  const profile = await registered.json()
  assert.equal(profile.login, login)
  assert.notEqual(anonymousCookie, client.cookie())
  assert.match(registered.headers.get('set-cookie')!, /HttpOnly; SameSite=Lax/)
  assert.equal((await client.request('/api/auth/me/')).headers.get('cache-control'), 'private, no-store')
  assert.deepEqual(await (await client.request('/api/ledger/')).json(), { subscriptions: [], payments: [] })

  const ai = () => client.write('/api/subscriptions/parse', 'POST', { text: 'Иви 399 рублей каждый месяц' })
  const parsed = await ai()
  assert.equal(parsed.status, 200)
  assert.deepEqual(await parsed.json(), validDraft)
  assert.deepEqual(await (await client.request('/api/ledger/')).json(), { subscriptions: [], payments: [] })
  draft = { ...validDraft, amountRub: '399.00' }
  assert.equal((await ai()).status, 502)
  draft = { service: 'Иви', amountRub: 399, nextChargeDate: null, category: 'Фильмы' }
  assert.equal((await ai()).status, 502)
  upstreamStatus = 429
  const limited = await ai()
  assert.equal(limited.status, 429)
  assert.equal(limited.headers.get('retry-after'), '11')
  assert.equal((await client.write('/api/subscriptions/parse', 'POST', { text: 'a'.repeat(8192) })).status, 413)

  const date = new Date(Date.now() + 8 * 86_400_000).toISOString().slice(0, 10)
  const form = { name: 'Иви', category: 'Фильмы', amount: 499.5, date, automatic: false, period: { count: 1, unit: 'month' as const } }
  const created = await client.write('/api/subscriptions/', 'POST', form)
  assert.equal(created.status, 201)
  const sub = await created.json()
  assert.deepEqual({ ...form, id: sub.id, scheduledThrough: date }, sub)
  const ledger = async () => (await client.request('/api/ledger/')).json()
  const [first, second] = await Promise.all([ledger(), ledger()])
  assert.equal(first.payments.length, 1)
  assert.deepEqual(first, second)
  const due = first.payments[0]
  assert.equal(due.amount, 499.5)
  assert.equal(due.subscriptionId, sub.id)
  assert.equal(due.paid, false)

  const outsider = browser()
  assert.equal((await outsider.write('/api/auth/register/', 'POST', { ...register, login: login + '-2', email: '2' + register.email })).status, 201)
  const subPath = '/api/subscriptions/' + sub.id + '/'
  const duePath = '/api/payments/' + due.id + '/'
  assert.equal((await outsider.request(subPath)).status, 404)
  assert.equal((await outsider.write(duePath + 'mark-paid/', 'POST')).status, 404)
  assert.equal((await client.write(subPath, 'PATCH', { amount: 549.9 })).status, 200)
  assert.equal((await ledger()).payments[0].id, due.id)
  assert.equal((await ledger()).payments[0].amount, 549.9)

  const paid = await client.write(duePath + 'mark-paid/', 'POST')
  assert.equal(paid.status, 200)
  const paidRecord = await paid.json()
  assert.equal(paidRecord.paid, true)
  assert.deepEqual(await (await client.write(duePath + 'mark-paid/', 'POST')).json(), paidRecord)
  const deleted = await client.write(subPath, 'DELETE')
  assert.equal(deleted.status, 204)
  assert.equal(await deleted.text(), '')
  assert.deepEqual(await ledger(), { subscriptions: [], payments: [{ ...paidRecord, subscriptionId: null }] })

  // Two reads can both detect stale data. Refresh must still only create one payment per date.
  const today = todayInMoscow()
  const scheduled = await (await client.write('/api/subscriptions/', 'POST', { ...form, date: today, automatic: true })).json()
  const future = occurrence(today, form.period, 1)!
  await pool.query('DELETE FROM payments WHERE user_id = $1 AND subscription_id = $2 AND date = $3', [profile.id, scheduled.id, future])
  await pool.query('UPDATE subscriptions SET scheduled_through = $1 WHERE user_id = $2 AND id = $3', [today, profile.id, scheduled.id])
  await pool.query('UPDATE payments SET paid = false WHERE user_id = $1 AND subscription_id = $2 AND date = $3', [profile.id, scheduled.id, today])

  const responses = await Promise.all([client.request('/api/ledger/'), client.request('/api/ledger/')])
  assert.ok(responses.some(response => response.headers.get('server-timing')?.includes('ledger_schedule;dur=')))
  const [refreshed, repeated] = await Promise.all(responses.map(response => response.json()))
  assert.deepEqual(refreshed, repeated)
  assert.equal(refreshed.subscriptions[0].scheduledThrough, future)
  assert.deepEqual(refreshed.payments.filter((item: { subscriptionId: string | null }) => item.subscriptionId === scheduled.id)
    .map((item: { date: string; paid: boolean }) => [item.date, item.paid]), [[today, true], [future, false]])
  const warm = await client.request('/api/ledger/')
  assert.doesNotMatch(warm.headers.get('server-timing')!, /ledger_tx/)
  assert.deepEqual(await warm.json(), refreshed)
  assert.deepEqual(await (await outsider.request('/api/ledger/')).json(), { subscriptions: [], payments: [] })

  assert.equal((await client.write('/api/auth/logout/', 'POST')).status, 204)
  assert.equal((await client.request('/api/ledger/')).status, 401)
  const relogin = await client.write('/api/auth/login/', 'POST', { login, password: register.password, remember: true })
  assert.equal(relogin.status, 200)
  assert.match(relogin.headers.get('set-cookie')!, /Expires=/)
  assert.deepEqual(await relogin.json(), profile)
})
