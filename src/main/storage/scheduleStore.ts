import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import {
    isRecurrence,
    isScheduleTarget,
    sameTarget,
    type ScheduleInput,
    type ScheduledEntries,
    type ScheduledEntry,
    type ScheduleTarget
} from '../../shared/model/schedule'
import { dueAt, isDueDate, isTimeValue, nextDueDate } from '../../shared/util/schedule'
import { isRecord, JsonDirectoryStore, SAFE_ID } from './jsonDirectoryStore'

function now(): string {
    return new Date().toISOString()
}

function parseEntry(raw: unknown, fallbackId: string): ScheduledEntry | null {
    if (!isRecord(raw) || !SAFE_ID.test(fallbackId)) return null
    if (!isScheduleTarget(raw.target)) return null
    if (!isDueDate(raw.dueDate)) return null

    const time = isTimeValue(raw.time) ? raw.time : null
    const recurrence = isRecurrence(raw.recurrence) ? raw.recurrence : 'none'
    const createdAt =
        typeof raw.createdAt === 'string' && !Number.isNaN(Date.parse(raw.createdAt))
            ? raw.createdAt
            : now()

    return {
        id: fallbackId,
        target: raw.target,
        dueDate: raw.dueDate,
        time,
        recurrence,
        done: raw.done === true,
        lastCompleted:
            typeof raw.lastCompleted === 'string' && !Number.isNaN(Date.parse(raw.lastCompleted))
                ? raw.lastCompleted
                : null,
        notifiedAt:
            typeof raw.notifiedAt === 'string' && !Number.isNaN(Date.parse(raw.notifiedAt))
                ? raw.notifiedAt
                : null,
        createdAt
    }
}

function byDue(left: ScheduledEntry, right: ScheduledEntry): number {
    return dueAt(left.dueDate, left.time) - dueAt(right.dueDate, right.time)
}

/**
 * Due dates for checklist items and board cards. One file per entry, in a
 * folder that notes and boards never scan. The index is loaded once at startup
 * so the reminder poll is a cheap in-memory check.
 */
export class ScheduleStore {
    private readonly store: JsonDirectoryStore
    private entries: ScheduledEntry[] = []

    constructor(directory: string) {
        this.store = new JsonDirectoryStore(directory)
    }

    async init(): Promise<void> {
        await this.store.init()
        this.entries = await this.scanUnsafe()
    }

    list(): Promise<ScheduledEntries> {
        return this.store.enqueue(async () =>
            [...this.entries]
                .sort(byDue)
                .map((entry) => ({ ...entry, target: { ...entry.target } }))
        )
    }

    get(id: string): Promise<ScheduledEntry | null> {
        return this.store.enqueue(async () => {
            const entry = this.entries.find((candidate) => candidate.id === id)
            return entry ? { ...entry, target: { ...entry.target } } : null
        })
    }

    find(target: ScheduleTarget): Promise<ScheduledEntry | null> {
        return this.store.enqueue(async () => {
            const entry = this.entries.find((candidate) => sameTarget(candidate.target, target))
            return entry ? { ...entry, target: { ...entry.target } } : null
        })
    }

    upsert(target: ScheduleTarget, input: ScheduleInput): Promise<ScheduledEntry> {
        return this.store.enqueue(async () => {
            if (!isScheduleTarget(target)) throw new Error('That item cannot be scheduled.')
            if (!isDueDate(input?.dueDate)) throw new Error('Choose a valid due date.')
            const time = isTimeValue(input.time) ? input.time : null
            const recurrence = isRecurrence(input.recurrence) ? input.recurrence : 'none'

            const existing = this.entries.find((entry) => sameTarget(entry.target, target))
            if (existing) {
                existing.dueDate = input.dueDate
                existing.time = time
                existing.recurrence = recurrence
                existing.notifiedAt = null
                await this.writeUnsafe(existing)
                return { ...existing, target: { ...existing.target } }
            }

            const entry: ScheduledEntry = {
                id: randomUUID(),
                target: { ...target },
                dueDate: input.dueDate,
                time,
                recurrence,
                done: false,
                lastCompleted: null,
                notifiedAt: null,
                createdAt: now()
            }
            this.entries.push(entry)
            await this.writeUnsafe(entry)
            return { ...entry, target: { ...entry.target } }
        })
    }

    remove(target: ScheduleTarget): Promise<boolean> {
        return this.store.enqueue(async () => {
            const existing = this.entries.find((entry) => sameTarget(entry.target, target))
            if (!existing) return false
            this.entries = this.entries.filter((entry) => entry.id !== existing.id)
            await fs.rm(this.filePath(existing.id), { force: true })
            return true
        })
    }

    removeById(id: string): Promise<boolean> {
        return this.store.enqueue(async () => {
            const existing = this.entries.find((entry) => entry.id === id)
            if (!existing) return false
            this.entries = this.entries.filter((entry) => entry.id !== id)
            await fs.rm(this.filePath(existing.id), { force: true })
            return true
        })
    }

    /** Marks done, or rolls a recurring item forward to its next period. */
    complete(id: string, at: Date = new Date()): Promise<ScheduledEntry | null> {
        return this.store.enqueue(async () => {
            const entry = this.entries.find((candidate) => candidate.id === id)
            if (!entry) return null

            entry.lastCompleted = now()
            entry.notifiedAt = null
            if (entry.recurrence === 'none') {
                entry.done = true
            } else {
                entry.dueDate = nextDueDate(entry.dueDate, entry.recurrence, at)
                entry.done = false
            }
            await this.writeUnsafe(entry)
            return { ...entry, target: { ...entry.target } }
        })
    }

    markNotified(id: string): Promise<void> {
        return this.store.enqueue(async () => {
            const entry = this.entries.find((candidate) => candidate.id === id)
            if (!entry) return
            entry.notifiedAt = now()
            await this.writeUnsafe(entry)
        })
    }

    /** Entries whose reminder time has passed and that have not been announced. */
    dueReminders(at: number = Date.now()): Promise<ScheduledEntry[]> {
        return this.store.enqueue(async () =>
            this.entries
                .filter(
                    (entry) =>
                        !entry.done &&
                        entry.time !== null &&
                        entry.notifiedAt === null &&
                        dueAt(entry.dueDate, entry.time) <= at
                )
                .sort(byDue)
                .map((entry) => ({ ...entry, target: { ...entry.target } }))
        )
    }

    clearForNote(noteId: string): Promise<void> {
        return this.store.enqueue(async () => {
            const stale = this.entries.filter(
                (entry) => entry.target.kind === 'task' && entry.target.noteId === noteId
            )
            for (const entry of stale) await fs.rm(this.filePath(entry.id), { force: true })
            this.entries = this.entries.filter((entry) => !stale.includes(entry))
        })
    }

    clearForNotes(noteIds: string[]): Promise<void> {
        return this.store.enqueue(async () => {
            const wanted = new Set(noteIds)
            const stale = this.entries.filter(
                (entry) => entry.target.kind === 'task' && wanted.has(entry.target.noteId)
            )
            for (const entry of stale) await fs.rm(this.filePath(entry.id), { force: true })
            this.entries = this.entries.filter((entry) => !stale.includes(entry))
        })
    }

    clearForBoard(boardId: string): Promise<void> {
        return this.store.enqueue(async () => {
            const stale = this.entries.filter(
                (entry) => entry.target.kind === 'card' && entry.target.boardId === boardId
            )
            for (const entry of stale) await fs.rm(this.filePath(entry.id), { force: true })
            this.entries = this.entries.filter((entry) => !stale.includes(entry))
        })
    }

    reset(): Promise<void> {
        return this.store.enqueue(async () => {
            for (const entry of this.entries) {
                await fs.rm(this.filePath(entry.id), { force: true })
            }
            this.entries = []
        })
    }

    private async writeUnsafe(entry: ScheduledEntry): Promise<void> {
        await this.store.writeJson(this.filePath(entry.id), entry)
    }

    private filePath(id: string): string {
        return path.join(this.store.directoryPath, `${id}.json`)
    }

    private async scanUnsafe(): Promise<ScheduledEntry[]> {
        const entries = await fs.readdir(this.store.directoryPath, { withFileTypes: true })
        const result: ScheduledEntry[] = []

        for (const entry of entries) {
            if (!entry.isFile() || !entry.name.endsWith('.json')) continue
            const id = entry.name.slice(0, -'.json'.length)
            if (!SAFE_ID.test(id)) continue

            try {
                const contents = await fs.readFile(
                    path.join(this.store.directoryPath, entry.name),
                    'utf8'
                )
                const parsed = parseEntry(JSON.parse(contents) as unknown, id)
                if (parsed) result.push(parsed)
            } catch (error) {
                console.warn(`[schedule] Skipped unreadable entry ${entry.name}`, error)
            }
        }

        return result.sort(byDue)
    }
}
