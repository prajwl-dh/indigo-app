import type { Recurrence } from '../model/schedule'

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/

export function isDueDate(value: unknown): value is string {
    if (typeof value !== 'string') return false
    const match = DATE.exec(value)
    if (!match) return false
    const year = Number(match[1])
    const month = Number(match[2])
    const day = Number(match[3])
    if (month < 1 || month > 12 || day < 1 || day > 31) return false
    const date = new Date(year, month - 1, day)
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
}

export function isTimeValue(value: unknown): value is string {
    return typeof value === 'string' && TIME.test(value)
}

export function toDateParts(value: string): { year: number; month: number; day: number } | null {
    const match = DATE.exec(value)
    if (!match || !isDueDate(value)) return null
    return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) }
}

export function toISODate(date: Date): string {
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
}

export function startOfDay(date: Date): Date {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

export function daysBetween(from: string, to: Date): number {
    const parts = toDateParts(from)
    if (!parts) return 0
    const a = startOfDay(new Date(parts.year, parts.month - 1, parts.day)).getTime()
    const b = startOfDay(to).getTime()
    return Math.round((a - b) / 86_400_000)
}

/** The moment an item is due, in local time. Date-only items default to 09:00. */
export function dueAt(dueDate: string, time: string | null): number {
    const parts = toDateParts(dueDate)
    if (!parts) return Number.NaN
    const hours = time && isTimeValue(time) ? Number(time.slice(0, 2)) : 9
    const minutes = time && isTimeValue(time) ? Number(time.slice(3)) : 0
    return new Date(parts.year, parts.month - 1, parts.day, hours, minutes).getTime()
}

/**
 * Advances a due date by one period until it lands after today. A date that
 * is already in the future is advanced exactly one period, so a missed week
 * does not silently pile up several occurrences.
 */
export function nextDueDate(
    dueDate: string,
    recurrence: Recurrence,
    now: Date = new Date()
): string {
    const parts = toDateParts(dueDate)
    if (!parts || recurrence === 'none') return dueDate

    let date = new Date(parts.year, parts.month - 1, parts.day)
    const today = startOfDay(now).getTime()

    // One step at a time keeps month lengths honest (Jan 31 -> Feb 28).
    for (let step = 0; step < 1200; step += 1) {
        switch (recurrence) {
            case 'daily':
                date.setDate(date.getDate() + 1)
                break
            case 'weekly':
                date.setDate(date.getDate() + 7)
                break
            case 'monthly': {
                const wanted = parts.day
                const next = new Date(date.getFullYear(), date.getMonth() + 1, 1)
                const lastDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate()
                next.setDate(Math.min(wanted, lastDay))
                date = next
                break
            }
        }
        if (startOfDay(date).getTime() > today) break
    }

    return toISODate(date)
}

export type DueBucket = 'overdue' | 'today' | 'soon' | 'later'

export function dueBucket(dueDate: string, now: Date = new Date()): DueBucket {
    const days = daysBetween(dueDate, now)
    if (days < 0) return 'overdue'
    if (days === 0) return 'today'
    if (days <= 7) return 'soon'
    return 'later'
}

/** A short, plain label for a due date, used in lists and on cards. */
export function dueLabel(dueDate: string, time: string | null, now: Date = new Date()): string {
    const days = daysBetween(dueDate, now)
    const clock = time ? ` · ${time}` : ''

    if (days < 0) {
        const count = Math.abs(days)
        return `${count} ${count === 1 ? 'day' : 'days'} overdue${clock}`
    }
    if (days === 0) return `Today${clock}`
    if (days === 1) return `Tomorrow${clock}`

    const parts = toDateParts(dueDate)
    if (!parts) return dueDate
    const date = new Date(parts.year, parts.month - 1, parts.day)
    const sameYear = date.getFullYear() === now.getFullYear()
    const label = new Intl.DateTimeFormat(undefined, {
        weekday: days <= 7 ? 'short' : undefined,
        month: 'short',
        day: 'numeric',
        ...(sameYear ? {} : { year: 'numeric' })
    }).format(date)
    return `${label}${clock}`
}
