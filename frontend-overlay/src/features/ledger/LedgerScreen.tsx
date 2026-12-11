import { useEffect, useRef, useState } from 'react'
import type { Payment } from '../../demoData'
import { Icon } from '../../ui'
import { Sidebar } from '../dashboard/components/Sidebar'
import type { Theme } from '../dashboard/model/types'
import { EntryEditor } from './EntryEditor'
import type { Mutation } from './useLedger'
import { LedgerDeleteDialog } from './LedgerDeleteDialog'
import { LedgerRow } from './LedgerRow'
import { LedgerToolbar } from './LedgerToolbar'
import { selectLedgerCategories, selectLedgerRows } from './selectors'
import type {
	EntryFields,
	EntryKind,
	Ledger,
	LedgerEntry,
	LedgerFilter,
	SortOrder,
} from './model'
import { SubscriptionDetails } from './SubscriptionDetails'
import './ledger.css'

type EditAction =
	{ type: 'edit'; entry?: LedgerEntry } | { type: 'delete'; entry: LedgerEntry }

export function LedgerScreen({
	kind,
	selectedId,
	ledger,
	mutate,
	storageError,
	theme,
	setTheme,
	onLogout,
	onDismissNotice,
}: {
	kind: EntryKind
	selectedId?: string
	ledger: Ledger
	mutate: Mutation
	storageError: boolean
	theme: Theme
	setTheme: (theme: Theme) => void
	onLogout: () => void
	onDismissNotice?: () => void
}) {
	const [query, setQuery] = useState('')
	const subscriptions = kind === 'subscriptions'
	const defaultOrder: SortOrder = subscriptions ? 'oldest' : 'due'
	const [sortOrder, setSortOrder] = useState<SortOrder>(defaultOrder)
	const [filter, setFilter] = useState<LedgerFilter>('all')
	const [action, setAction] = useState<EditAction>()
	const [detailsId, setDetailsId] = useState<string>()
	const details = ledger.subscriptions.find(({ id }) => id === detailsId)
	const editorKind =
		action?.type === 'edit' && action.entry
			? 'paid' in action.entry
				? 'payments'
				: 'subscriptions'
			: kind
	const [message, setMessage] = useState('')
	const heading = useRef<HTMLHeadingElement>(null)
	const selectedRow = useRef<HTMLLIElement>(null)
	const visible = selectLedgerRows(ledger, kind, query, filter, sortOrder)
	const isFiltering = Boolean(query.trim()) || filter !== 'all'

	useEffect(() => {
		heading.current?.focus()
		selectedRow.current?.scrollIntoView({ block: 'nearest' })
	}, [])

	async function saveEntry(fields: EntryFields) {
		const previous = action?.type === 'edit' ? action.entry : undefined
		try {
			await mutate(`/api/${editorKind}/${previous ? previous.id + '/' : ''}`, previous ? 'PATCH' : 'POST', fields)
		} catch (error) { setMessage(String(error)); return }
		if (!details) setQuery('')
		setAction(undefined)
		setMessage(
			previous
				? 'Изменения сохранены'
				: editorKind === 'subscriptions'
					? 'Подписка добавлена'
					: 'Платёж добавлен',
		)
	}

	async function markPaid(payment: Payment) {
		try { await mutate(`/api/payments/${payment.id}/mark-paid/`, 'POST') }
		catch (error) { setMessage(String(error)); return }
		setMessage(`${payment.name}: платёж отмечен оплаченным`)
		if (!details) heading.current?.focus({ preventScroll: true })
	}

	async function removeEntry(entry: LedgerEntry) {
		const isSubscription = 'period' in entry
		try { await mutate(`/api/${isSubscription ? 'subscriptions' : 'payments'}/${entry.id}/`, 'DELETE') }
		catch (error) { setMessage(String(error)); return }
		setAction(undefined)
		setMessage(isSubscription ? 'Подписка удалена' : 'Платёж удалён')
		if (!details) heading.current?.focus()
	}

	return (
		<div className='dashboard-shell ledger-shell' data-theme={theme}>
			<Sidebar
				theme={theme}
				setTheme={setTheme}
				view={subscriptions ? 'subscriptions' : 'ledger-payments'}
				onLogout={onLogout}
				onDismissNotice={onDismissNotice}
			/>
			<main className='dash-main ledger-main'>
				<header className='ledger-heading'>
					<div>
						<a className='ledger-back' href='#dashboard'>
							<Icon name='chevron-left' size={14} /> Обзор расходов
						</a>
						<h1 ref={heading} tabIndex={-1}>
							Подписки и платежи
						</h1>
					</div>
					<button
						className='ledger-button ledger-primary'
						onClick={() => setAction({ type: 'edit' })}
					>
						<Icon name='plus' size={18} /> Добавить
					</button>
				</header>

				<section
					className='dash-card ledger-card'
					aria-label={subscriptions ? 'Список подписок' : 'Список платежей'}
				>
					<LedgerToolbar
						subscriptions={subscriptions}
						query={query}
						sortOrder={sortOrder}
						defaultOrder={defaultOrder}
						filter={filter}
						onQueryChange={setQuery}
						onSortOrderChange={setSortOrder}
						onFilterChange={setFilter}
					/>
					<p role='status'>
						{message}
					</p>
					{storageError && (
						<p className='ledger-error' role='alert'>
							Сервер недоступен. Проверьте подключение.
						</p>
					)}
					{visible.length === 0 ? (
						<div className='ledger-empty'>
							<Icon name={isFiltering ? 'search' : 'subscriptions'} size={26} />
							<p>
								{isFiltering
									? 'Ничего не найдено'
									: subscriptions
										? 'Здесь появятся ваши подписки'
										: 'Здесь появятся ваши платежи'}
							</p>
							{isFiltering && (
								<button
									className='ledger-button'
									onClick={() => {
										setQuery('')
										setFilter('all')
									}}
								>
									{filter === 'all' ? 'Очистить поиск' : 'Сбросить фильтры'}
								</button>
							)}
						</div>
					) : (
						<ul className='ledger-list'>
							{visible.map((entry) => (
								<LedgerRow
									key={entry.id}
									entry={entry}
									selected={entry.id === selectedId}
									rowRef={entry.id === selectedId ? selectedRow : undefined}
									onDetails={(subscription) => setDetailsId(subscription.id)}
									onMarkPaid={markPaid}
									onEdit={(entry) => setAction({ type: 'edit', entry })}
									onDelete={(entry) => setAction({ type: 'delete', entry })}
								/>
							))}
						</ul>
					)}
				</section>
				{details && !action && (
					<SubscriptionDetails
						subscription={details}
						payments={ledger.payments}
						onClose={() => setDetailsId(undefined)}
						onEdit={(entry) => setAction({ type: 'edit', entry })}
						onDelete={(entry) => setAction({ type: 'delete', entry })}
						onMarkPaid={markPaid}
					/>
				)}
				{action?.type === 'edit' && (
					<EntryEditor
						kind={editorKind}
						entry={action.entry}
						categories={selectLedgerCategories(ledger)}
						onClose={() => setAction(undefined)}
						onSave={saveEntry}
					/>
				)}
				{action?.type === 'delete' && (
					<LedgerDeleteDialog
						entry={action.entry}
						onClose={() => setAction(undefined)}
						onConfirm={() => removeEntry(action.entry)}
					/>
				)}
			</main>
		</div>
	)
}

