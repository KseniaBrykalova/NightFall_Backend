//хеширование-проверка пароля-обновление сессии и запись userid 
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { argon2id, hash, verify } from 'argon2'
import { Router, type Request, type RequestHandler } from 'express'
import type { Pool } from 'pg'
import { ApiError, onlyFields, requireObject } from './contracts.ts'

declare module 'express-session' {
  interface SessionData {
    userId?: number
    csrfToken?: string
  }
}

function save(req: Request) {
  return new Promise<void>((resolve, reject) => {
    req.session.save(error => error ? reject(error) : resolve())
  })
}

async function startSession(req: Request, userId: number, remember: boolean) {
  await new Promise<void>((resolve, reject) => {
    req.session.regenerate(error => error ? reject(error) : resolve())
  })
  req.session.userId = userId
  if (remember) req.session.cookie.maxAge = 14 * 24 * 60 * 60 * 1000
  await save(req)
}
//проверяет адрес фронтенда
export function requireCsrf(origin: string): RequestHandler {
  return (req, _res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next()
    const token = req.get('X-CSRFToken')
    const expected = req.session.csrfToken
    if (req.get('Origin') !== origin || !token || !expected ||
        Buffer.byteLength(token) !== Buffer.byteLength(expected) ||
        !timingSafeEqual(Buffer.from(token), Buffer.from(expected))) {
      throw new ApiError(403, 'CSRF_REJECTED', 'Не удалось подтвердить запрос. Обновите страницу.')
    }
    next()
  }
}

export const requireUser: RequestHandler = (req, _res, next) => {
  if (!req.session.userId) throw new ApiError(401, 'AUTH_REQUIRED', 'Войдите в аккаунт.')
  next()
}

type User = { id: number; login: string; email: string; name: string }

const loginPattern = /^[!-~]{3,24}$/
const passwordPattern = /^(?=.*[a-zA-Z])(?=.*[0-9])\S{8,72}$/u
const emailPattern = /^[^\s@]+@(?:[a-z\d](?:[a-z\d-]*[a-z\d])?\.)+[a-z\d](?:[a-z\d-]*[a-z\d])?$/i

export function authRoutes(pool: Pool, secure: boolean) {
  const router = Router()
  let dummyHash: Promise<string> | undefined
  router.get('/csrf/', async (req, res) => {//выдает токен текущей сессии 
    if (!req.session.csrfToken) {
      req.session.csrfToken = randomBytes(32).toString('hex')
      await save(req)
    }
    res.json({ csrfToken: req.session.csrfToken })
  })
//Пришли нужные поля
  router.post('/register/', async (req, res) => {
    const body = requireObject(req.body)
    onlyFields(body, ['login', 'email', 'name', 'password'])
    const { login, email, name, password } = body
    if (typeof login !== 'string' || !loginPattern.test(login) ||
        typeof email !== 'string' || email.trim().length > 254 || !emailPattern.test(email.trim()) ||
        typeof name !== 'string' || Array.from(name.trim()).length > 50 || name.includes('\0') || email.includes('\0') ||
        typeof password !== 'string' || !passwordPattern.test(password) || password.includes('\0')) {
      throw new ApiError(400, 'INVALID_PROFILE', 'Проверьте логин, email, имя и пароль.')
    }
    //ВЫЧИСЛЕНИЕ ХЕША И ПАРОЛЯ (регистрация)
    const passwordHash = await hash(password, { type: argon2id })
    const { rows: [user] } = await pool.query<User>(
      'INSERT INTO users (login,email,name,password_hash) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id,login,email,name',
      [login.toLowerCase(), email.trim().toLowerCase(), name.trim(), passwordHash],
    )
    if (!user) throw new ApiError(409, 'ACCOUNT_EXISTS', 'Логин или email уже используется.')
    await startSession(req, user.id, false) //пользователь сразу открывается в кабинете
    res.status(201).json(user)
  })
//post сервер получил логин и пароль (вход)
  router.post('/login/', async (req, res) => {
    const body = requireObject(req.body)
    onlyFields(body, ['login', 'password', 'remember'])
    const { login, password, remember } = body
    if (typeof login !== 'string' || typeof password !== 'string' ||
        (remember !== undefined && typeof remember !== 'boolean')) {
      throw new ApiError(400, 'INVALID_CREDENTIALS', 'Введите логин и пароль.')
    }
    if (!loginPattern.test(login) || !passwordPattern.test(password) || password.includes('\0')) {
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Неверный логин или пароль.')
    }
    //ищем пользователя по логину
    const { rows: [user] } = await pool.query<User & { password_hash: string }>(
      'SELECT id,login,email,name,password_hash FROM users WHERE login=$1', [login.toLowerCase()],
    )
    const passwordHash = user?.password_hash ?? await (dummyHash ??= hash(randomBytes(32), { type: argon2id }))
    //проверка введенного пароля по хешу
    if (!(await verify(passwordHash, password)) || !user) {
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Неверный логин или пароль.')
    }
    await startSession(req, user.id, remember === true)
    const { id, email, name } = user
    res.json({ id, login: user.login, email, name })
  })
//берет userid из сессии читает профиль и возвращает фронтенду 
  router.get('/me/', requireUser, async (req, res) => {
    const { rows: [user] } = await pool.query<User>('SELECT id,login,email,name FROM users WHERE id=$1', [req.session.userId])
    if (!user) throw new ApiError(401, 'AUTH_REQUIRED', 'Войдите в аккаунт.')
    res.json(user)
  })
//удаляет серверную сессию и очищает куки
  router.post('/logout/', requireUser, async (req, res) => {
    await new Promise<void>((resolve, reject) => {
      req.session.destroy(error => error ? reject(error) : resolve())
    })
    res.clearCookie('sessionid', { httpOnly: true, secure, sameSite: 'lax' })
    res.sendStatus(204)
  })
  return router
}
