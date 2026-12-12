/**
 * A revision is the full text of a note at a moment in time. Revisions live in
 * their own folder and are never derived from the note itself, so editing a
 * note can never quietly rewrite its past.
 */
export type NoteRevision = {
    id: string
    noteId: string
    title: string
    body: string
    /** When the captured content was the live version of the note. */
    capturedAt: string
}

export type NoteRevisions = NoteRevision[]

/** Old revisions are pruned per note, so history stays bounded on disk. */
export const MAX_REVISIONS_PER_NOTE = 30

/**
 * Autosave runs often. A new revision is only captured when the previous one
 * is older than this, unless the capture is forced (for example before a
 * restore, so the restore itself can be undone).
 */
export const HISTORY_INTERVAL_MS = 60_000
