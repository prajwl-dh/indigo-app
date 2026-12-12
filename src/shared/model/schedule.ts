/**
 * Scheduling is stored beside notes and boards rather than inside them. A
 * checklist item is identified by its block id, which is the same handle the
 * editor and the Tasks view already use to tick it.
 */
export type ScheduleTarget =
    | { kind: 'task'; noteId: string; blockId: string }
    | { kind: 'card'; boardId: string; cardId: string }

export type Recurrence = 'none' | 'daily' | 'weekly' | 'monthly'

export type ScheduleInput = {
    /** Local calendar day, YYYY-MM-DD. */
    dueDate: string
    /** Local time, HH:mm, or null for a date-only item. */
    time: string | null
    recurrence: Recurrence
}

export type ScheduledEntry = {
    id: string
    target: ScheduleTarget
    dueDate: string
    time: string | null
    recurrence: Recurrence
    /** Kept for files written by earlier versions; the agenda no longer completes entries. */
    done: boolean
    lastCompleted: string | null
    notifiedAt: string | null
    createdAt: string
}

export type ScheduledEntries = ScheduledEntry[]

export const RECURRENCES: Recurrence[] = ['none', 'daily', 'weekly', 'monthly']

export const RECURRENCE_LABELS: Record<Recurrence, string> = {
    none: 'Does not repeat',
    daily: 'Every day',
    weekly: 'Every week',
    monthly: 'Every month'
}

export const RECURRENCE_SHORT_LABELS: Record<Recurrence, string> = {
    none: '',
    daily: 'Daily',
    weekly: 'Weekly',
    monthly: 'Monthly'
}

const SAFE_PART = /^[A-Za-z0-9_-]{1,80}$/

export function isRecurrence(value: unknown): value is Recurrence {
    return value === 'none' || value === 'daily' || value === 'weekly' || value === 'monthly'
}

export function isScheduleTarget(value: unknown): value is ScheduleTarget {
    if (!value || typeof value !== 'object') return false
    const target = value as Record<string, unknown>
    if (target.kind === 'task') {
        return (
            typeof target.noteId === 'string' &&
            SAFE_PART.test(target.noteId) &&
            typeof target.blockId === 'string' &&
            target.blockId.length > 0 &&
            target.blockId.length <= 120
        )
    }
    if (target.kind === 'card') {
        return (
            typeof target.boardId === 'string' &&
            SAFE_PART.test(target.boardId) &&
            typeof target.cardId === 'string' &&
            target.cardId.length > 0 &&
            target.cardId.length <= 120
        )
    }
    return false
}

export function sameTarget(left: ScheduleTarget, right: ScheduleTarget): boolean {
    if (left.kind !== right.kind) return false
    if (left.kind === 'task' && right.kind === 'task') {
        return left.noteId === right.noteId && left.blockId === right.blockId
    }
    if (left.kind === 'card' && right.kind === 'card') {
        return left.boardId === right.boardId && left.cardId === right.cardId
    }
    return false
}
