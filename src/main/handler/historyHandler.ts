import { ipcMain } from 'electron'
import type { NotesStore } from '../storage/notesStore'
import type { HistoryStore } from '../storage/historyStore'
import { friendlyError } from './errors'

export function historyHandler(history: HistoryStore, notesStore: NotesStore): void {
    ipcMain.handle('history:list', async (_event, noteId: unknown) => {
        if (typeof noteId !== 'string') throw new Error('A note identifier is required.')
        try {
            return await history.listForNote(noteId)
        } catch (error) {
            console.error('[history:list]', error)
            throw friendlyError(error, 'Could not read this note’s history.')
        }
    })

    ipcMain.handle('history:restore', async (_event, noteId: unknown, revisionId: unknown) => {
        if (typeof noteId !== 'string' || typeof revisionId !== 'string') {
            throw new Error('A note and a revision are required.')
        }

        try {
            const current = await notesStore.getNote(noteId)
            const revision = await history.get(revisionId)
            if (!current || !revision || revision.noteId !== noteId) return null

            // The text being replaced becomes a revision of its own, so a
            // restore can always be undone from the same panel.
            await history.captureNow(current)
            return await notesStore.updateNote({
                id: noteId,
                title: revision.title,
                body: revision.body
            })
        } catch (error) {
            console.error('[history:restore]', error)
            throw friendlyError(error, 'Could not restore that version.')
        }
    })
}
