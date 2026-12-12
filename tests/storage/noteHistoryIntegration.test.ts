import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HistoryStore } from '../../src/main/storage/historyStore'
import { NotesStore } from '../../src/main/storage/notesStore'
import { ScheduleStore } from '../../src/main/storage/scheduleStore'

let root: string
let history: HistoryStore
let schedule: ScheduleStore
let notes: NotesStore

beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'indigo-note-history-'))
    history = new HistoryStore(join(root, 'history'))
    schedule = new ScheduleStore(join(root, 'schedule'))
    await history.init()
    await schedule.init()
    notes = new NotesStore(join(root, 'notes'), history, schedule)
    await notes.init()
})

afterEach(async () => {
    await rm(root, { recursive: true, force: true })
})

describe('note history integration', () => {
    it('saves the replaced text when a note is edited', async () => {
        const created = await notes.createNote()
        const original = await notes.updateNote({ id: created.id, title: 'First', body: 'one' })

        // Force the next snapshot past the throttle so the edit is recorded.
        await history.captureNow(original)
        await notes.updateNote({ id: created.id, title: 'Second', body: 'two' })

        const revisions = await history.listForNote(created.id)
        expect(revisions.map((revision) => revision.title)).toContain('First')
    })

    it('removes revisions and due dates when a note is deleted', async () => {
        const created = await notes.createNote()
        await history.captureNow(await notes.updateNote({ id: created.id, title: 'Keep me' }))
        await schedule.upsert(
            { kind: 'task', noteId: created.id, blockId: 'block-1' },
            { dueDate: '2026-01-15', time: null, recurrence: 'none' }
        )

        await notes.deleteNote(created.id)

        expect(await history.listForNote(created.id)).toEqual([])
        expect(await schedule.list()).toEqual([])
    })

    it('clears both side stores on reset', async () => {
        const created = await notes.createNote()
        await history.captureNow(await notes.updateNote({ id: created.id, title: 'Gone' }))
        await schedule.upsert(
            { kind: 'task', noteId: created.id, blockId: 'block-1' },
            { dueDate: '2026-01-15', time: null, recurrence: 'none' }
        )

        await notes.reset()

        expect(await history.listForNote(created.id)).toEqual([])
        expect(await schedule.list()).toEqual([])
    })
})
