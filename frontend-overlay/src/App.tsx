import { useEffect, useState } from 'react'
import Dashboard from './Dashboard'
import AuthScreen from './features/auth/AuthScreen'
import type { Theme } from './features/dashboard/model/types'
import { LedgerScreen } from './features/ledger/LedgerScreen'
import { paymentsHref, subscriptionsHref } from './features/ledger/model'
import { api, type User } from './api'
import { useLedger } from './features/ledger/useLedger'

const noticeStorageKey = 'nightfall-sidebar-notice-dismissed'

function wasNoticeDismissed() {
	try {
		return sessionStorage.getItem(noticeStorageKey) === '1'
	} catch {
		return false
	}
}

export default function App() {
	const [route, setRoute] = useState(window.location.hash)
	const [noticeDismissed, setNoticeDismissed] = useState(wasNoticeDismissed)
	const [theme, setTheme] = useState<Theme>('dark')
	const [user, setUser] = useState<User | null>(null)
	const [checking, setChecking] = useState(true)
	const { ledger, mutate, storageError } = useLedger(user?.id)

	useEffect(() => {
		api<User>('/api/auth/me/').then(setUser).catch(() => setUser(null)).finally(() => setChecking(false))
	}, [])

	useEffect(() => {
		const syncScreen = () => setRoute(window.location.hash)
		window.addEventListener('hashchange', syncScreen)
		return () => window.removeEventListener('hashchange', syncScreen)
	}, [])

	function navigate(hash: string) {
		setRoute(hash)
		window.location.hash = hash
	}

	function updateNotice(dismissed: boolean) {
		setNoticeDismissed(dismissed)
		try {
			if (dismissed) sessionStorage.setItem(noticeStorageKey, '1')
			else sessionStorage.removeItem(noticeStorageKey)
		} catch {
			// Если хранилище недоступно, скрываем карточку до перезагрузки вкладки.
		}
	}

	async function onLogout() {
		try { await api('/api/auth/logout/', 'POST') } catch { window.alert('Не удалось завершить сессию'); return }
		setUser(null)
		updateNotice(false)
		navigate('')
	}

	if (checking) return <p>Загрузка...</p>
	if (!user) return <AuthScreen onAuthenticated={(account) => { setUser(account); navigate('#dashboard') }} />
	const onDismissNotice = noticeDismissed ? undefined : () => updateNotice(true)
	const showPayments =
		route === paymentsHref || route.startsWith(`${paymentsHref}/`)
	if (route === subscriptionsHref || showPayments) {
		return (
			<LedgerScreen
				key={route}
				kind={showPayments ? 'payments' : 'subscriptions'}
				selectedId={route.split('/')[2]}
				ledger={ledger}
				mutate={mutate}
				storageError={storageError}
				theme={theme}
				setTheme={setTheme}
				onLogout={onLogout}
				onDismissNotice={onDismissNotice}
			/>
		)
	}
	if (route === '#dashboard' || route.startsWith('#dashboard/')) {
		return (
			<Dashboard
				onLogout={onLogout}
				onDismissNotice={onDismissNotice}
				theme={theme}
				setTheme={setTheme}
				payments={ledger.payments}
			/>
		)
	}
	return <><p>Вы вошли в NightFall.</p><button onClick={() => navigate('#dashboard')}>Открыть дашборд</button><button onClick={onLogout}>Выйти</button></>
}

