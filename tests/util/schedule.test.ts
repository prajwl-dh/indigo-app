import { describe, expect, it } from 'vitest'
import {
    dueAt,
    dueBucket,
    dueLabel,
    isDueDate,
    isTimeValue,
    nextDueDate,
    toISODate
} from '../../src/shared/util/schedule'

const NOW = new Date(2026, 0, 15, 12, 0, 0) // 15 Jan 2026, local noon

describe('schedule utilities', () => {
    it('accepts real calendar dates and rejects impossible ones', () => {
        expect(isDueDate('2026-02-28')).toBe(true)
        expect(isDueDate('2024-02-29')).toBe(true)
        expect(isDueDate('2026-02-30')).toBe(false)
        expect(isDueDate('2026-13-01')).toBe(false)
        expect(isDueDate('15/01/2026')).toBe(false)
        expect(isTimeValue('09:30')).toBe(true)
        expect(isTimeValue('24:00')).toBe(false)
    })

    it('advances a recurring date one period past today', () => {
        expect(nextDueDate('2026-01-15', 'daily', NOW)).toBe('2026-01-16')
        expect(nextDueDate('2026-01-10', 'weekly', NOW)).toBe('2026-01-17')
        expect(nextDueDate('2026-01-31', 'monthly', NOW)).toBe('2026-02-28')
        expect(nextDueDate('2024-01-31', 'monthly', new Date(2024, 0, 15))).toBe('2024-02-29')
        expect(nextDueDate('2026-01-15', 'none', NOW)).toBe('2026-01-15')
    })

    it('skips over several missed periods without piling them up', () => {
        expect(nextDueDate('2026-01-01', 'weekly', NOW)).toBe('2026-01-22')
    })

    it('groups dates into honest buckets', () => {
        expect(dueBucket('2026-01-14', NOW)).toBe('overdue')
        expect(dueBucket('2026-01-15', NOW)).toBe('today')
        expect(dueBucket('2026-01-20', NOW)).toBe('soon')
        expect(dueBucket('2026-02-20', NOW)).toBe('later')
    })

    it('names the due date in plain words', () => {
        expect(dueLabel('2026-01-14', null, NOW)).toBe('1 day overdue')
        expect(dueLabel('2026-01-15', '09:30', NOW)).toBe('Today · 09:30')
        expect(dueLabel('2026-01-16', null, NOW)).toBe('Tomorrow')
    })

    it('resolves a due moment in local time with a 9am fallback', () => {
        const withTime = new Date(dueAt('2026-01-15', '14:05'))
        expect([withTime.getHours(), withTime.getMinutes()]).toEqual([14, 5])
        const without = new Date(dueAt('2026-01-15', null))
        expect([without.getHours(), without.getMinutes()]).toEqual([9, 0])
        expect(toISODate(new Date(2026, 0, 5))).toBe('2026-01-05')
    })
})
