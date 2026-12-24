import type { RequestHandler } from 'express'
import type { Pool } from 'pg'
import { ApiError, onlyFields, record, requireObject, validAmount, validDate, validPeriod } from './contracts.ts'

const categories = ['Музыка', 'Фильмы', 'Игры', 'Образование', 'Облако', 'Связь', 'Программы', 'Спорт', 'Другое']
const retryHint = 'Заполните поля вручную.'

export function validDraft(data: unknown) {
  if (!record(data) || Object.keys(data).length !== 5) return false
  const { service, amountRub, nextChargeDate, period, category } = data
  return (service === null || (typeof service === 'string' && service.trim().length > 0)) &&
    (amountRub === null || validAmount(amountRub, 0, Number.MAX_SAFE_INTEGER / 100)) &&
    (nextChargeDate === null || validDate(nextChargeDate)) &&
    (period === null || validPeriod(period, Number.MAX_SAFE_INTEGER)) &&
    typeof category === 'string' && categories.includes(category)
}

function badResponse() {
  return new ApiError(502, 'INVALID_AI_RESPONSE', 'Некорректный ответ ИИ. ' + retryHint)
}

export function parseDraft(pool: Pool, aiOrigin: string | undefined, fetchAi: typeof fetch): RequestHandler {
  return async (req, res) => {
    const body = requireObject(req.body)
    onlyFields(body, ['text'])
    const text = typeof body.text === 'string' ? body.text.trim() : ''
    if (!text || Array.from(text).length > 1000) throw new ApiError(400, 'INVALID_TEXT', 'Введите от 1 до 1000 символов.')
    if (!aiOrigin) throw new ApiError(503, 'AI_UNAVAILABLE', 'ИИ пока недоступен. ' + retryHint)

    const result = await pool.query(
      `UPDATE users SET ai_window = CASE WHEN ai_window <= now() - interval '1 minute' THEN now() ELSE ai_window END,
       ai_requests = CASE WHEN ai_window <= now() - interval '1 minute' THEN 1 ELSE ai_requests + 1 END
       WHERE id = $1 AND (ai_window <= now() - interval '1 minute' OR ai_requests < 10)`,
      [req.session.userId],
    )
    if (!result.rowCount) {
      res.set('Retry-After', '60')
      throw new ApiError(429, 'AI_RATE_LIMIT', 'Слишком много запросов к ИИ. ' + retryHint)
    }
//обрашаюсь к сервису коли 
    const signal = AbortSignal.timeout(13000)
    let upstream: Response
    try {
      upstream = await fetchAi(aiOrigin + '/api/subscriptions/parse', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }), signal, redirect: 'error',
      })
    } catch {
      if (signal.aborted) throw new ApiError(504, 'AI_TIMEOUT', 'ИИ не ответил вовремя. ' + retryHint)
      throw new ApiError(503, 'AI_UNAVAILABLE', 'ИИ недоступен. ' + retryHint)
    }
    if (upstream.status === 429) {
      const retryAfter = upstream.headers.get('Retry-After')
      if (retryAfter) res.set('Retry-After', retryAfter)
      void upstream.body?.cancel().catch(() => undefined)
      throw new ApiError(429, 'AI_RATE_LIMIT', 'Слишком много запросов к ИИ. ' + retryHint)
    }
    if (!upstream.ok) {
      void upstream.body?.cancel().catch(() => undefined)
      if (upstream.status === 504) throw new ApiError(504, 'AI_TIMEOUT', 'ИИ не ответил вовремя. ' + retryHint)
      if (upstream.status === 502) throw badResponse()
      throw new ApiError(503, 'AI_UNAVAILABLE', 'ИИ недоступен. ' + retryHint)
    }
    let draft: unknown
    try {
      draft = await upstream.json()
    } catch {
      if (signal.aborted) throw new ApiError(504, 'AI_TIMEOUT', 'ИИ не ответил вовремя. ' + retryHint)
      throw badResponse()
    }
//возвращается результат 
    if (!validDraft(draft)) throw badResponse()
    res.json(draft)
  }
}
