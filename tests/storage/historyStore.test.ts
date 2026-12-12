import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Note } from '../../src/shared/model/note'
import { MAX_REVISIONS_PER_NOTE } from '../../src/shared/model/history'
import { HistoryStore } from '../../src/main/storage/historyStore'

let directory: string
let store: HistoryStore

function note(overrides: Partial<Note> = {}): Note {
    return {
        id: 'note-1',
        title: 'A title',
        body: JSON.stringify([{ type: 'paragraph', content: 'Some text', children: [] }]),
        lastModified: new Date().toISOString(),
        createdAt: '2026-01-01T00:00:00.000Z',
        isFavorite: false,
        isInTrash: false,
        tags: [],
        color: null,
        isDraft: false,
        ...overrides
    }
}

beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'indigo-history-'))
    store = new HistoryStore(directory)
    await store.init()
})

afterEach(async () => {
    await rm(directory, { recursive: true, force: true })
})

describe('history store', () => {
    it('captures the first version and throttles autosave revisions', async () => {
        const first = note()
        expect(await store.captureIfDue(first)).not.toBeNull()
        // Same content is never stored twice.
        expect(await store.captureIfDue(first)).toBeNull()
        // A different edit within the interval is skipped.
        const edited = note({ title: 'Edited fast' })
        expect(await store.captureIfDue(edited)).toBeNull()

        const forced = await store.captureNow(edited)
        expect(forced?.title).toBe('Edited fast')

        const revisions = await store.listForNote('note-1')
        expect(revisions.map((revision) => revision.title)).toEqual(['Edited fast', 'A title'])
        expect(revisions[0].capturedAt).toBe(edited.lastModified)
    })

    it('keeps an index that survives a reopen', async () => {
        await store.captureIfDue(note())
        const reopened = new HistoryStore(directory)
        await reopened.init()
        expect((await reopened.listForNote('note-1')).length).toBe(1)
    })

    it('caps the number of revisions per note', async () => {
        for (let index = 0; index < MAX_REVISIONS_PER_NOTE + 5; index += 1) {
            await store.captureNow(
                note({
                    title: `Version ${index}`,
                    lastModified: new Date(Date.UTC(2026, 0, 15, 12, 0, index)).toISOString()
                })
            )
        }
        const revisions = await store.listForNote('note-1')
        expect(revisions).toHaveLength(MAX_REVISIONS_PER_NOTE)
        expect(revisions[0].title).toBe(`Version ${MAX_REVISIONS_PER_NOTE + 4}`)
    })

    it('does not keep empty drafts', async () => {
        const blank = note({ title: '', body: '' })
        expect(await store.captureIfDue(blank)).toBeNull()
        expect(await store.listForNote('note-1')).toEqual([])
    })

    it('clears revisions for a note and on reset', async () => {
        await store.captureNow(note())
        await store.captureNow(note({ id: 'note-2' }))

        await store.clearForNote('note-1')
        expect(await store.listForNote('note-1')).toEqual([])
        expect(await store.listForNote('note-2')).toHaveLength(1)

        await store.reset()
        expect(await store.listForNote('note-2')).toEqual([])
    })
})
