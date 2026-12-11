import { useCallback, useEffect, useState, useRef } from 'react'
import { api } from '../../api'
import type { Ledger } from './model'

export type Mutation = (path: string, method: string, data?: unknown) => Promise<void>
const empty: Ledger = {subscriptions: [], payments: []}

function normalize(data: Ledger): Ledger {
  return {
    subscriptions: data.subscriptions.map(x => ({...x, date: x.date || '', scheduledThrough: x.scheduledThrough || undefined})),
    payments: data.payments.map(x => ({...x, date: x.date || '', subscriptionId: x.subscriptionId || undefined}))
  }
}

export function useLedger(userId?: number) {
  const [ledger,setLedger] = useState<Ledger>(empty)
  const [storageError,setStorageError] = useState(false)
  const current = useRef(userId)
  current.current = userId
  const refresh = useCallback(async () => {
    if (!userId) return
    try {
      const data = normalize(await api<Ledger>('/api/ledger/'))
      if (current.current === userId) { setLedger(data); setStorageError(false) }
    } catch {
      if (current.current === userId) setStorageError(true)
    }
  }, [userId])
  useEffect(() => {
    setLedger(empty)
    void refresh()
    const timer = window.setInterval(() => void refresh(), 60000)
    const onFocus = () => void refresh()
    window.addEventListener('focus', onFocus)
    window.addEventListener('online', onFocus)
    return () => { window.clearInterval(timer); window.removeEventListener('focus',onFocus); window.removeEventListener('online',onFocus) }
  }, [refresh])
  const mutate: Mutation = async (path, method, data) => {
    await api(path, method, data)
    await refresh()
  }
  return {ledger, mutate, storageError}
}

