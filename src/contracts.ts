export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message)
  }
}

export function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function requireObject(value: unknown): Record<string, unknown> {
  if (!record(value)) throw new ApiError(400, 'INVALID_BODY', 'Ожидается JSON-объект.')
  return value
}

export function onlyFields(body: Record<string, unknown>, fields: string[]) {
  if (Object.keys(body).some(key => !fields.includes(key))) {
    throw new ApiError(400, 'INVALID_FIELDS', 'Запрос содержит неизвестные или серверные поля.')
  }
}

export const units = ['day', 'week', 'month', 'year'] as const
export type Unit = typeof units[number]
export type Period = { count: number; unit: Unit }

export function validPeriod(value: unknown, maximum: number): value is Period {
  return record(value) && Object.keys(value).length === 2 &&
    typeof value.count === 'number' && Number.isSafeInteger(value.count) &&
    value.count >= 1 && value.count <= maximum && units.includes(value.unit as Unit)
}

export function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')) return false
  const time = Date.parse(value + 'T00:00:00Z')
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value
}

export function validAmount(value: unknown, minimum: number, maximum: number): value is number {
  if (typeof value !== 'number' || value < minimum || value > maximum) return false
  const kopecks = Math.round(value * 100)
  return Number.isSafeInteger(kopecks) && kopecks / 100 === value
}

export type Expense = { name: string; category: string; amount: number; date: string | null; automatic: boolean }
export type SubscriptionForm = Expense & { period: Period }
export type PaymentForm = Expense & { paid: boolean }

export function expenseForm(body: Record<string, unknown>): Expense {
  const { name, category, amount, date, automatic } = body
  if (typeof name !== 'string' || !name.trim() || Array.from(name.trim()).length > 120 || name.includes('\0')) {
    throw new ApiError(400, 'INVALID_NAME', 'Укажите название до 120 символов.')
  }
  if (typeof category !== 'string' || Array.from(category).length > 80 || category.includes('\0')) {
    throw new ApiError(400, 'INVALID_CATEGORY', 'Укажите категорию длиной до 80 символов.')
  }
  if (!validAmount(amount, 0.01, 9_999_999_999.99)) {
    throw new ApiError(400, 'INVALID_AMOUNT', 'Укажите сумму от 0,01 до 9 999 999 999,99 ₽ с точностью до копейки.')
  }
  if (date !== null && !validDate(date)) {
    throw new ApiError(400, 'INVALID_DATE', 'Укажите существующую дату в формате ГГГГ-ММ-ДД.')
  }
  if (typeof automatic !== 'boolean') {
    throw new ApiError(400, 'INVALID_AUTOMATIC', 'Укажите, выполняется ли оплата автоматически.')
  }
  return { name: name.trim(), category, amount, date, automatic }
}

export function subscriptionForm(body: Record<string, unknown>): SubscriptionForm {
  const common = expenseForm(body)
  if (!validPeriod(body.period, 3650)) throw new ApiError(400, 'INVALID_PERIOD', 'Укажите период от 1 до 3650.')
  return { ...common, period: body.period }
}

export function paymentForm(body: Record<string, unknown>): PaymentForm {
  const common = expenseForm(body)
  if (typeof body.paid !== 'boolean') throw new ApiError(400, 'INVALID_PAID', 'Укажите статус оплаты.')
  return { ...common, paid: body.paid }
}

export function mark(name: string) {
  return Array.from(name)[0].toUpperCase()
}
