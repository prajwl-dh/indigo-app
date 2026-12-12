import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ScheduleInput, ScheduleTarget } from '../../src/shared/model/schedule'
import { ScheduleStore } from '../../src/main/storage/scheduleStore'

const TASK: ScheduleTarget = { kind: 'task', noteId: 'note-1', blockId: 'block-1' }
const CARD: ScheduleTarget = { kind: 'card', boardId: 'board-1', cardId: 'card-1' }
const INPUT: ScheduleInput = { dueDate: '2026-01-15', time: '09:30', recurrence: 'none' }

let directory: string
let store: ScheduleStore

beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'indigo-schedule-'))
    store = new ScheduleStore(directory)
    await store.init()
})

afterEach(async () => {
    await rm(directory, { recursive: true, force: true })
})

describe('schedule store', () => {
    it('upserts one entry per target and reloads it', async () => {
        const created = await store.upsert(TASK, INPUT)
        expect(created.dueDate).toBe('2026-01-15')

        const changed = await store.upsert(TASK, { ...INPUT, dueDate: '2026-02-01' })
        expect(changed.id).toBe(created.id)
        expect(await store.list()).toHaveLength(1)

        const reopened = new ScheduleStore(directory)
        await reopened.init()
        expect((await reopened.find(TASK))?.dueDate).toBe('2026-02-01')
    })

    it('marks one-off items done and rolls recurring ones forward', async () => {
        const oneOff = await store.upsert(TASK, INPUT)
        expect((await store.complete(oneOff.id))?.done).toBe(true)

        const recurring = await store.upsert(CARD, {
            dueDate: '2026-01-15',
            time: null,
            recurrence: 'weekly'
        })
        const next = await store.complete(recurring.id, new Date(2026, 0, 15, 12))
        expect(next?.dueDate).toBe('2026-01-22')
        expect(next?.done).toBe(false)
        expect(next?.lastCompleted).not.toBeNull()
    })

    it('only announces reminders whose time has passed, once', async () => {
        const entry = await store.upsert(TASK, INPUT)
        const at = new Date(2026, 0, 15, 10, 0).getTime()

        expect(await store.dueReminders(at)).toHaveLength(1)
        await store.markNotified(entry.id)
        expect(await store.dueReminders(at)).toHaveLength(0)

        // A repeating entry is rolled forward instead, which clears the
        // announcement for its next occurrence.
        const recurring = await store.upsert(CARD, { ...INPUT, recurrence: 'weekly' })
        expect(await store.dueReminders(at)).toHaveLength(1)
        const next = await store.complete(recurring.id, new Date(2026, 0, 15, 10))
        expect(next?.dueDate).not.toBe(INPUT.dueDate)
        expect(await store.dueReminders(at)).toHaveLength(0)
    })

    it('removes entries and clears by owner', async () => {
        await store.upsert(TASK, INPUT)
        await store.upsert(CARD, INPUT)

        expect(await store.remove(TASK)).toBe(true)
        expect(await store.list()).toHaveLength(1)

        await store.clearForBoard('board-1')
        expect(await store.list()).toEqual([])

        await store.upsert(TASK, INPUT)
        await store.clearForNote('note-1')
        expect(await store.list()).toEqual([])
    })

    it('rejects malformed dates', async () => {
        await expect(store.upsert(TASK, { ...INPUT, dueDate: '2026-02-30' })).rejects.toThrow(
            'valid due date'
        )
    })
})
