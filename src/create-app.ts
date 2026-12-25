import connectPgSimple from 'connect-pg-simple'
import express, { type ErrorRequestHandler, type RequestHandler } from 'express'
import session from 'express-session'
import type { Pool } from 'pg'
import { parseDraft } from './ai.ts'
import { authRoutes, requireCsrf, requireUser } from './auth.ts'
import { ApiError } from './contracts.ts'
import { ledgerRoutes } from './ledger.ts'
//хранилище сессий
const PgStore = connectPgSimple(session)

type Config = {
  pool: Pool
  sessionSecret: string
  frontendOrigin: string
  aiOrigin?: string
  secure?: boolean
  fetchAi?: typeof fetch
}

const readJson: RequestHandler = (req, _res, next) => {
  if (!req.is('application/json')) throw new ApiError(415, 'INVALID_CONTENT_TYPE', 'Передайте данные в формате application/json.')
  next()
}
//один обработчик ошибок для всего апи 
const errors: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error)
  if (error instanceof ApiError) {
    res.status(error.status).json({ error: { code: error.code, message: error.message } })
  } else if (error.type === 'entity.too.large') {
    res.status(413).json({ error: { code: 'BODY_TOO_LARGE', message: 'Запрос слишком большой.' } })
  } else if (error.type === 'entity.parse.failed' || error instanceof URIError) {
    res.status(400).json({ error: { code: 'INVALID_BODY', message: 'Некорректный запрос.' } })
  } else if (error.status === 415) {
    res.status(415).json({ error: { code: 'INVALID_CONTENT_TYPE', message: 'Формат тела запроса не поддерживается.' } })
  } else if (error.code === '23505') {
    res.status(409).json({ error: { code: 'RECORD_CONFLICT', message: 'Запись с этими данными уже существует.' } })
  } else {
    console.error('NightFall API error', error.name, error.code)
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Не удалось выполнить запрос.' } })
  }
}

export function buildApp(config: Config, app = express()) {
  const { pool, sessionSecret, frontendOrigin, aiOrigin, secure = false, fetchAi = fetch } = config
  app.disable('x-powered-by')
  if (secure) app.set('trust proxy', 1)
  app.get('/health/', (_req, res) => { res.json({ status: 'ok' }) })//express отвечает 
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'private, no-store')//ответы с данными кабинета не надо сохранять в кэше
    next()
  }, session({//читает cookie sessionid
    name: 'sessionid', secret: sessionSecret,
    store: new PgStore({ pool, pruneSessionInterval: secure ? false : 900 }),
    saveUninitialized: false, resave: false,
    cookie: { httpOnly: true, secure, sameSite: 'lax' },
  }), requireCsrf(frontendOrigin))//проверяет адрес фронтенда и токен

//Express проверяет, что пользователь вошёл, и передаёт запрос в parseDraft() ии
  app.post('/api/subscriptions/parse', requireUser, readJson, express.json({ limit: '8kb' }), parseDraft(pool, aiOrigin, fetchAi))
  app.use('/api', (req, res, next) => {
    const expectedBody = ['PUT', 'PATCH'].includes(req.method) ||
      (req.method === 'POST' && !/\/(?:logout|mark-paid)\/?$/.test(req.path))
    if (expectedBody) return readJson(req, res, next)
    next()
  }, express.json({ limit: '32kb' }))

  app.use('/api/auth', authRoutes(pool, secure))
//подключает регистрацию, вход, выход и профиль из auth.ts.
  app.use('/api', requireUser, ledgerRoutes(pool))//Подключаются журнал, подписки и платежи
  app.use((_req, _res, next) => next(new ApiError(404, 'NOT_FOUND', 'Запись не найдена.')))
  app.use(errors)
  return app
}
