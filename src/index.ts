import express from 'express'
import { buildApp } from './create-app.ts'
import { createPool } from './db.ts'

const { DATABASE_URL, SESSION_SECRET, FRONTEND_ORIGIN, AI_ORIGIN } = process.env
const secure = process.env.NODE_ENV === 'production' || process.env.VERCEL === '1'

function origin(value: string | undefined, name: string, required: boolean) {
  if (!value && !required) return undefined
  if (!value) throw new Error(name + ' is required')
  const url = new URL(value)
  if (!['http:', 'https:'].includes(url.protocol) || (secure && url.protocol !== 'https:') || value !== url.origin) {
    throw new Error(name + ' must be an origin without a trailing slash')
  }
  return url.origin
}

if (!DATABASE_URL) throw new Error('DATABASE_URL is required')
if (!SESSION_SECRET || SESSION_SECRET.length < 32) throw new Error('SESSION_SECRET must have at least 32 characters')

export default buildApp({
  pool: createPool(DATABASE_URL),
  sessionSecret: SESSION_SECRET,
  frontendOrigin: origin(FRONTEND_ORIGIN, 'FRONTEND_ORIGIN', true)!,
  aiOrigin: origin(AI_ORIGIN, 'AI_ORIGIN', false),
  secure,
}, express())
