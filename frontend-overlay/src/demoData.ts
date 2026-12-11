export interface Payment {
	id: string
	subscriptionId?: string
	generated?: boolean
	name: string
	category: string
	amount: number
	date: string
	paid: boolean
	automatic: boolean
	brand: string
	mark: string
}

const subscriptions = [
	{
		name: 'Spotify',
		category: 'Музыка',
		amount: 299,
		brand: 'spotify',
		mark: '≋',
		day: 1,
	},
	{
		name: 'Netflix',
		category: 'Развлечения',
		amount: 799,
		brand: 'netflix',
		mark: 'N',
		day: 1,
	},
	{
		name: 'iCloud+',
		category: 'Хранилище',
		amount: 149,
		brand: 'icloud',
		mark: '☁',
		day: 1,
	},
	{
		name: 'Яндекс Плюс',
		category: 'Развлечения',
		amount: 399,
		brand: 'yandex',
		mark: 'Я',
		day: 1,
	},
	{
		name: 'Аренда гаража',
		category: 'Дом',
		amount: 4500,
		brand: 'home',
		mark: '⌂',
		day: 1,
	},
	{
		name: 'Домашний интернет',
		category: 'Связь',
		amount: 650,
		brand: 'internet',
		mark: '↔',
		day: 3,
	},
	{
		name: 'Счёт за газ',
		category: 'Дом',
		amount: 1200,
		brand: 'gas',
		mark: '♨',
		day: 8,
	},
	{
		name: 'Adobe',
		category: 'Работа',
		amount: 890,
		brand: 'adobe',
		mark: 'A',
		day: 14,
	},
	{
		name: 'Мобильная связь',
		category: 'Связь',
		amount: 314,
		brand: 'mobile',
		mark: '▥',
		day: 22,
	},
]

export const demoServiceMarks = new Map(
	subscriptions.map(({ brand, mark }) => [brand, { brand, mark }]),
)

// Изолированный демонстрационный набор. После подключения API заменяется его ответом.
const householdHistoryAdjustments = [-200, -600, -650, -1100, -40, 0]
export const months = Array.from({length:6}, (_, i) => {
	const d = new Date()
	d.setDate(1)
	d.setMonth(d.getMonth() - 5 + i)
	return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`
})
export const payments: Payment[] = months.flatMap((month, monthIndex) =>
	subscriptions.map((subscription, index) => ({
		id: `${month}-${index}`,
		...subscription,
		amount:
			subscription.amount +
			(subscription.category === 'Дом'
				? householdHistoryAdjustments[monthIndex]
				: 0),
		date: `${month}-${String(subscription.day).padStart(2, '0')}`,
		paid: monthIndex < months.length - 1 || index < 5,
		automatic: !['Дом'].includes(subscription.category),
	})),
)

const currencyFormatter = new Intl.NumberFormat('ru-RU', {
	style: 'currency',
	currency: 'RUB',
	minimumFractionDigits: 0,
	maximumFractionDigits: 2,
})

const shortMonthFormatter = new Intl.DateTimeFormat('ru-RU', { month: 'short' })
const monthFormatter = new Intl.DateTimeFormat('ru-RU', {
	month: 'long',
	year: 'numeric',
})
const dateFormatter = new Intl.DateTimeFormat('ru-RU', {
	day: 'numeric',
	month: 'long',
	year: 'numeric',
})

export const currency = (amount: number) => currencyFormatter.format(amount)

export function monthLabel(month: string, short = false) {
	const date = new Date(`${month}-01T12:00:00`)
	const label = (short ? shortMonthFormatter : monthFormatter).format(date)
	return label.charAt(0).toUpperCase() + label.slice(1).replace(' г.', '')
}

export const fullDate = (date: string) =>
	date ? dateFormatter.format(new Date(`${date}T12:00:00`)) : 'Дата не указана'

