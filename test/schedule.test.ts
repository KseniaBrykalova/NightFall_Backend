import assert from 'node:assert/strict'
import { test } from 'node:test'
import { occurrence, scheduledDates, todayInMoscow } from '../src/schedule.ts'

test('anchors monthly occurrences to the original day', () => {
  const period = { count: 1, unit: 'month' } as const
  assert.equal(occurrence('2027-01-31', period, 1), '2027-02-28')
  assert.equal(occurrence('2027-01-31', period, 2), '2027-03-31')
  assert.deepEqual(scheduledDates('2027-01-31', period, null, '2027-02-28'), ['2027-02-28', '2027-03-31'])
  assert.deepEqual(scheduledDates('2027-01-31', period, '2027-03-31', '2027-03-01'), [])
})

test('catches up from the stored date and uses Moscow midnight', () => {
  assert.deepEqual(scheduledDates('2027-01-01', { count: 1, unit: 'day' }, '2027-01-02', '2027-01-04'),
    ['2027-01-03', '2027-01-04', '2027-01-05'])
  assert.equal(todayInMoscow(new Date('2027-01-01T22:00:00Z')), '2027-01-02')
})
