import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import {
    HISTORY_INTERVAL_MS,
    MAX_REVISIONS_PER_NOTE,
    type NoteRevision,
    type NoteRevisions
} from '../../shared/model/history'
import type { Note } from '../../shared/model/note'
import { isDocumentEmpty } from '../../shared/util/noteDocument'
import { isRecord, JsonDirectoryStore, SAFE_ID } from './jsonDirectoryStore'

function now(): string {
    return new Date().toISOString()
}

function parseRevision(raw: unknown, fallbackId: string): NoteRevision | null {
    if (!isRecord(raw) || !SAFE_ID.test(fallbackId)) return null
    if (typeof raw.title !== 'string' || typeof raw.body !== 'string') return null

    const noteId = typeof raw.noteId === 'string' && SAFE_ID.test(raw.noteId) ? raw.noteId : null
    if (!noteId) return null

    const capturedAt =
        typeof raw.capturedAt === 'string' && !Number.isNaN(Date.parse(raw.capturedAt))
            ? raw.capturedAt
            : now()

    return {
        id: fallbackId,
        noteId,
        title: raw.title,
        body: raw.body,
        capturedAt
    }
}

function byNewest(left: NoteRevision, right: NoteRevision): number {
    return Date.parse(right.capturedAt) - Date.parse(left.capturedAt)
}

/**
 * One JSON file per revision, in a folder of its own. The in-memory index is
 * read once at startup so autosave never has to scan the directory on every
 * keystroke. All writes still go through the store's serialized queue.
 */
export class HistoryStore {
    private readonly store: JsonDirectoryStore
    private revisions: NoteRevision[] = []

    constructor(directory: string) {
        this.store = new JsonDirectoryStore(directory)
    }

    async init(): Promise<void> {
        await this.store.init()
        this.revisions = await this.scanUnsafe()
    }

    listForNote(noteId: string): Promise<NoteRevisions> {
        return this.store.enqueue(async () =>
            this.revisions
                .filter((revision) => revision.noteId === noteId)
                .sort(byNewest)
                .map((revision) => ({ ...revision }))
        )
    }

    get(id: string): Promise<NoteRevision | null> {
        return this.store.enqueue(async () => {
            const revision = this.revisions.find((entry) => entry.id === id)
            return revision ? { ...revision } : null
        })
    }

    /** Snapshot a note's current content, unless a recent revision already holds it. */
    captureIfDue(note: Note): Promise<NoteRevision | null> {
        return this.store.enqueue(() => this.captureUnsafe(note, false))
    }

    /** Snapshot unconditionally (apart from duplicate content), for a restore. */
    captureNow(note: Note): Promise<NoteRevision | null> {
        return this.store.enqueue(() => this.captureUnsafe(note, true))
    }

    private async captureUnsafe(note: Note, force: boolean): Promise<NoteRevision | null> {
        // An empty draft is not a version worth keeping.
        if (!note.title.trim() && isDocumentEmpty(note.body)) return null

        const latest = this.revisions
            .filter((revision) => revision.noteId === note.id)
            .sort(byNewest)[0]

        if (latest && latest.title === note.title && latest.body === note.body) return null
        if (!force && latest && Date.now() - Date.parse(latest.capturedAt) < HISTORY_INTERVAL_MS) {
            return null
        }

        const capturedAt =
            typeof note.lastModified === 'string' && !Number.isNaN(Date.parse(note.lastModified))
                ? note.lastModified
                : now()
        const revision: NoteRevision = {
            id: randomUUID(),
            noteId: note.id,
            title: note.title,
            body: note.body,
            capturedAt
        }

        await this.store.writeJson(this.filePath(revision.id), revision)
        this.revisions.push(revision)
        await this.pruneUnsafe(note.id)
        return { ...revision }
    }

    private async pruneUnsafe(noteId: string): Promise<void> {
        const forNote = this.revisions
            .filter((revision) => revision.noteId === noteId)
            .sort(byNewest)

        if (forNote.length <= MAX_REVISIONS_PER_NOTE) return

        for (const stale of forNote.slice(MAX_REVISIONS_PER_NOTE)) {
            this.revisions = this.revisions.filter((revision) => revision.id !== stale.id)
            await fs.rm(this.filePath(stale.id), { force: true })
        }
    }

    clearForNote(noteId: string): Promise<void> {
        return this.store.enqueue(async () => {
            const stale = this.revisions.filter((revision) => revision.noteId === noteId)
            for (const revision of stale) {
                await fs.rm(this.filePath(revision.id), { force: true })
            }
            this.revisions = this.revisions.filter((revision) => revision.noteId !== noteId)
        })
    }

    clearForNotes(noteIds: string[]): Promise<void> {
        return this.store.enqueue(async () => {
            const wanted = new Set(noteIds)
            const stale = this.revisions.filter((revision) => wanted.has(revision.noteId))
            for (const revision of stale) {
                await fs.rm(this.filePath(revision.id), { force: true })
            }
            this.revisions = this.revisions.filter((revision) => !wanted.has(revision.noteId))
        })
    }

    reset(): Promise<void> {
        return this.store.enqueue(async () => {
            for (const revision of this.revisions) {
                await fs.rm(this.filePath(revision.id), { force: true })
            }
            this.revisions = []
        })
    }

    private filePath(id: string): string {
        return path.join(this.store.directoryPath, `${id}.json`)
    }

    private async scanUnsafe(): Promise<NoteRevision[]> {
        const entries = await fs.readdir(this.store.directoryPath, { withFileTypes: true })
        const revisions: NoteRevision[] = []

        for (const entry of entries) {
            if (!entry.isFile() || !entry.name.endsWith('.json')) continue
            const id = entry.name.slice(0, -'.json'.length)
            if (!SAFE_ID.test(id)) continue

            try {
                const contents = await fs.readFile(
                    path.join(this.store.directoryPath, entry.name),
                    'utf8'
                )
                const revision = parseRevision(JSON.parse(contents) as unknown, id)
                if (revision) revisions.push(revision)
            } catch (error) {
                console.warn(`[history] Skipped unreadable revision ${entry.name}`, error)
            }
        }

        return revisions.sort(byNewest)
    }
}
