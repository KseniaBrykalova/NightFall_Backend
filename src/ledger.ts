import { Router } from 'express'
import type { Pool, PoolClient } from 'pg'
import { ApiError, mark, onlyFields, paymentForm, requireObject, subscriptionForm, type PaymentForm, type SubscriptionForm } from './contracts.ts'
import { transaction } from './db.ts'
import { refresh, todayInMoscow, type Schedule } from './schedule.ts'

type Payment = {
  id: string; name: string; category: string; amount: string; date: string | null
  automatic: boolean; paid: boolean; subscription_id: string | null
  generated: boolean; brand: string; mark: string
}

function subscriptionJson(row: Schedule) {
  const { id, name, category, amount, date, automatic, period_count, period_unit, scheduled_through } = row
  return { id, name, category, amount: Number(amount), date, automatic,
    period: { count: period_count, unit: period_unit }, scheduledThrough: scheduled_through }
}

function paymentJson(row: Payment) {
  const { id, name, category, amount, date, automatic, paid, subscription_id, generated, brand, mark } = row
  return { id, name, category, amount: Number(amount), date, automatic, paid,
    subscriptionId: subscription_id, generated, brand, mark }
}

const formFields = ['name', 'category', 'amount', 'date', 'automatic']
const subFields = [...formFields, 'period']
const payFields = [...formFields, 'paid']
const pending = 'WHERE user_id = $1 AND subscription_id = $2 AND generated AND NOT paid AND date >= $3'

function idParam(id: string) {
  if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)) throw notFound()
  return id
}

function notFound() {
  return new ApiError(404, 'NOT_FOUND', 'Запись не найдена.')
}

function withOwner<T>(pool: Pool, userId: number, operation: (client: PoolClient, today: string) => Promise<T>) {
  return transaction(pool, async client => {
    await client.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [userId])
    return operation(client, todayInMoscow())
  })
}

async function subscription(db: Pool | PoolClient, userId: number, id: string) {
  const { rows: [row] } = await db.query<Schedule>('SELECT * FROM subscriptions WHERE user_id = $1 AND id = $2', [userId, idParam(id)])
  if (!row) throw notFound()
  return row
}

async function payment(db: Pool | PoolClient, userId: number, id: string) {
  const { rows: [row] } = await db.query<Payment>('SELECT * FROM payments WHERE user_id = $1 AND id = $2', [userId, idParam(id)])
  if (!row) throw notFound()
  return row
}

async function subscriptions(db: Pool | PoolClient, userId: number) {
  const { rows } = await db.query<Schedule>('SELECT * FROM subscriptions WHERE user_id = $1 ORDER BY date, id', [userId])
  return rows.map(subscriptionJson)
}

async function payments(db: Pool | PoolClient, userId: number) {
  const { rows } = await db.query<Payment>('SELECT * FROM payments WHERE user_id = $1 ORDER BY date, id', [userId])
  return rows.map(paymentJson)
}

function subscriptionValues(form: SubscriptionForm) {
  return [form.name, form.category, form.amount, form.date, form.automatic, form.period.count, form.period.unit]
}

function paymentValues(form: PaymentForm) {
  return [form.name, form.category, form.amount, form.date, form.automatic, form.paid, mark(form.name)]
}

export function ledgerRoutes(pool: Pool) {
  const router = Router()
  router.get('/ledger/', async (req, res) => {
    const userId = req.session.userId!
    const data = await withOwner(pool, userId, async (db, today) => {
      await refresh(db, userId, today)
      return { subscriptions: await subscriptions(db, userId), payments: await payments(db, userId) }
    })
    res.json(data)
  })

  router.get('/subscriptions/', async (req, res) => { res.json(await subscriptions(pool, req.session.userId!)) })
  router.post('/subscriptions/', async (req, res) => {
    const userId = req.session.userId!
    const body = requireObject(req.body)
    onlyFields(body, subFields)
    const form = subscriptionForm(body)
    const created = await withOwner(pool, userId, async (db, today) => {
      const { rows: [row] } = await db.query<{ id: string }>(
        'INSERT INTO subscriptions (user_id, name, category, amount, date, automatic, period_count, period_unit) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',
        [userId, ...subscriptionValues(form)],
      )
      await refresh(db, userId, today)
      return subscriptionJson(await subscription(db, userId, row.id))
    })
    res.status(201).json(created)
  })

  router.get('/subscriptions/:id/', async (req, res) => { res.json(subscriptionJson(await subscription(pool, req.session.userId!, req.params.id))) })
  router.route('/subscriptions/:id/')
    .put(updateSubscription)
    .patch(updateSubscription)
    .delete(async (req, res) => {
      const userId = req.session.userId!
      const id = idParam(req.params.id)
      await withOwner(pool, userId, async (db, today) => {
        await db.query('DELETE FROM payments ' + pending, [userId, id, today])
        const result = await db.query('DELETE FROM subscriptions WHERE user_id = $1 AND id = $2', [userId, id])
        if (!result.rowCount) throw notFound()
      })
      res.sendStatus(204)
    })

  async function updateSubscription(req: import('express').Request<{ id: string }>, res: import('express').Response) {
    const userId = req.session.userId!
    const body = requireObject(req.body)
    onlyFields(body, subFields)
    const updated = await withOwner(pool, userId, async (db, today) => {
      const previous = await subscription(db, userId, req.params.id)
      const form = subscriptionForm(req.method === 'PATCH' ? { ...subscriptionJson(previous), ...body } : body)
      const changed = previous.date !== form.date || previous.period_count !== form.period.count || previous.period_unit !== form.period.unit
      await db.query(
        `UPDATE subscriptions SET name=$3, category=$4, amount=$5, date=$6, automatic=$7,
         period_count=$8, period_unit=$9, scheduled_through=CASE WHEN $10 THEN NULL ELSE scheduled_through END
         WHERE user_id=$1 AND id=$2`,
        [userId, previous.id, ...subscriptionValues(form), changed],
      )
      if (changed) {
        await db.query('DELETE FROM payments ' + pending, [userId, previous.id, today])
      } else {
        await db.query('UPDATE payments SET name=$4, category=$5, amount=$6, automatic=$7, mark=$8 ' + pending,
          [userId, previous.id, today, form.name, form.category, form.amount, form.automatic, mark(form.name)])
      }
      await refresh(db, userId, today)
      return subscriptionJson(await subscription(db, userId, previous.id))
    })
    res.json(updated)
  }

  router.get('/payments/', async (req, res) => { res.json(await payments(pool, req.session.userId!)) })
  router.post('/payments/', async (req, res) => {
    const body = requireObject(req.body)
    onlyFields(body, payFields)
    const form = paymentForm(body)
    const created = await withOwner(pool, req.session.userId!, async (db, today) => {
      const { rows: [row] } = await db.query<Payment>(
        'INSERT INTO payments (user_id,name,category,amount,date,automatic,paid,mark) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *',
        [req.session.userId, ...paymentValues({ ...form, paid: form.paid || Boolean(form.automatic && form.date && form.date <= today) })],
      )
      return paymentJson(row)
    })
    res.status(201).json(created)
  })

  router.get('/payments/:id/', async (req, res) => { res.json(paymentJson(await payment(pool, req.session.userId!, req.params.id))) })
  router.route('/payments/:id/')
    .patch(updatePayment)
    .put(updatePayment)
    .delete(async (req, res) => {
      const userId = req.session.userId!
      const id = idParam(req.params.id)
      await withOwner(pool, userId, async db => {
        const result = await db.query('DELETE FROM payments WHERE user_id = $1 AND id = $2', [userId, id])
        if (!result.rowCount) throw notFound()
      })
      res.sendStatus(204)
    })

  async function updatePayment(req: import('express').Request<{ id: string }>, res: import('express').Response) {
    const userId = req.session.userId!
    const body = requireObject(req.body)
    onlyFields(body, payFields)
    const updated = await withOwner(pool, userId, async (db, today) => {
      const previous = await payment(db, userId, req.params.id)
      const form = paymentForm(req.method === 'PATCH' ? { ...paymentJson(previous), ...body } : body)
      const paid = form.paid || Boolean(form.automatic && form.date && form.date <= today)
      const { rows: [row] } = await db.query<Payment>(
        'UPDATE payments SET name=$3,category=$4,amount=$5,date=$6,automatic=$7,paid=$8,mark=$9 WHERE user_id=$1 AND id=$2 RETURNING *',
        [userId, previous.id, ...paymentValues({ ...form, paid })],
      )
      return paymentJson(row)
    })
    res.json(updated)
  }

  router.post('/payments/:id/mark-paid/', async (req, res) => {
    const userId = req.session.userId!
    const id = idParam(req.params.id)
    const updated = await withOwner(pool, userId, async db => {
      const { rows: [row] } = await db.query<Payment>('UPDATE payments SET paid = true WHERE user_id = $1 AND id = $2 RETURNING *', [userId, id])
      if (!row) throw notFound()
      return paymentJson(row)
    })
    res.json(updated)
  })
  return router
}
