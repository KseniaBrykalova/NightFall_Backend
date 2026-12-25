import type { PoolClient } from 'pg'
import { mark, type Period, type Unit } from './contracts.ts'

const moscowDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit',
})
const millisecondsPerDay = 86_400_000

export type Schedule = {
  id: string
  name: string
  category: string
  amount: string
  date: string | null
  automatic: boolean
  period_count: number
  period_unit: Unit
  scheduled_through: string | null
}

export function todayInMoscow(now = new Date()) {
  return moscowDate.format(now)
}

function daysBetween(start: string, end: string) {
  return (Date.parse(end + 'T00:00:00Z') - Date.parse(start + 'T00:00:00Z')) / millisecondsPerDay
}

function monthIndex(value: string) {
  return Number(value.slice(0, 4)) * 12 + Number(value.slice(5, 7)) - 1
}
//рассчитывают даты списаний
export function occurrence(anchor: string, period: Period, index: number) {
  const offset = period.count * index
  const current = new Date(anchor + 'T00:00:00Z')
  if (period.unit === 'day' || period.unit === 'week') {
    current.setUTCDate(current.getUTCDate() + offset * (period.unit === 'week' ? 7 : 1))
  } else {
    const day = current.getUTCDate()
    const months = offset * (period.unit === 'year' ? 12 : 1)
    current.setUTCMonth(current.getUTCMonth() + months + 1, 0)
    current.setUTCDate(Math.min(day, current.getUTCDate()))
  }
  if (!Number.isFinite(current.getTime()) || current.getUTCFullYear() > 9999) return null
  return current.toISOString().slice(0, 10)
}

export function scheduledDates(anchor: string, period: Period, through: string | null, today: string) {
  if (through && through > today) return []
  const start = through ?? today
  const daily = period.unit === 'day' || period.unit === 'week'
  const distance = daily ? daysBetween(anchor, start) : monthIndex(start) - monthIndex(anchor)
  const stride = period.count * ({ day: 1, week: 7, month: 1, year: 12 }[period.unit])
  const dates: string[] = []
  for (let index = Math.max(0, Math.floor(distance / stride)); ; index++) {
    const due = occurrence(anchor, period, index)
    if (!due) return dates
    if (due < start || due === through) continue
    dates.push(due)
    if (due > today) return dates
  }
}
//добавляет плановые платежи без дублей и отмечает наступившие автоматические платежи как оплаченные в журнале
export async function refresh(client: PoolClient, userId: number, today: string, timing?: { calculationMs: number }) {
  await client.query(
    'UPDATE payments SET paid = true WHERE user_id = $1 AND automatic AND NOT paid AND date <= $2',
    [userId, today],
  )
  const { rows } = await client.query<Schedule>(
    'SELECT * FROM subscriptions WHERE user_id = $1 AND date IS NOT NULL AND (scheduled_through IS NULL OR scheduled_through <= $2)',
    [userId, today],
  )
  for (const sub of rows) {
    if (!sub.date) continue
    const started = timing && performance.now()
    const dates = scheduledDates(sub.date, { count: sub.period_count, unit: sub.period_unit }, sub.scheduled_through, today)
    if (timing && started !== undefined) timing.calculationMs += performance.now() - started
    if (!dates.length) continue
    await client.query(
      `INSERT INTO payments (user_id, subscription_id, name, category, amount, date, automatic, paid, generated, mark)
       SELECT $1, $2, $3, $4, $5, due, $6, $6 AND due <= $7, true, $8
       FROM unnest($9::date[]) AS due
       ON CONFLICT (subscription_id, date) WHERE generated DO NOTHING`,
      [userId, sub.id, sub.name, sub.category, sub.amount, sub.automatic, today, mark(sub.name), dates],
    )
    await client.query('UPDATE subscriptions SET scheduled_through = $1 WHERE id = $2 AND user_id = $3', [dates.at(-1), sub.id, userId])
  }
}
