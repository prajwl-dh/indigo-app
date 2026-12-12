import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useReducer,
    useRef,
    useState,
    type JSX,
    type ReactNode
} from 'react'
import type {
    Board,
    BoardCard,
    BoardCardLink,
    BoardColumn,
    BoardPatch,
    Boards
} from '../../../shared/model/board'
import type { NoteRevisions } from '../../../shared/model/history'
import type {
    Note,
    NoteExport,
    NotePatch,
    NoteTransferFormat,
    Notes,
    NotesSort,
    NotesView,
    SavedSearch,
    SavedSearches,
    StorageInfo,
    Tag,
    Tags
} from '../../../shared/model/note'
import { sameTarget } from '../../../shared/model/schedule'
import type {
    ScheduleInput,
    ScheduledEntries,
    ScheduledEntry,
    ScheduleTarget
} from '../../../shared/model/schedule'
import { findCard } from '../../../shared/model/board'
import {
    insertCard,
    insertColumn,
    moveCard as moveCardInColumns,
    moveColumn as moveColumnInColumns,
    removeCard,
    removeColumn,
    renameColumn as renameColumnInColumns,
    updateCard as updateCardInColumns
} from '../../../shared/util/boardOps'
import { isDocumentEmpty } from '../../../shared/util/noteDocument'
import { extractTasks, setTaskChecked, type NoteTask } from '../../../shared/util/noteTasks'
import { extractBoardLinkIds, extractNoteLinkIds } from '../../../shared/util/noteLinks'
import { noteMatchesSearch, parseSearch } from '../../../shared/util/noteSearch'
import {
    noteToHTMLFragment,
    noteToMarkdown,
    noteToText,
    transferLabel
} from '../../../shared/util/noteTransfer'
import { dueAt } from '../../../shared/util/schedule'
import { sameTag } from '../../../shared/util/tags'
import { countLabel } from '../lib/format'
import { messageFromError } from '../lib/errors'
import { DocumentSession } from './documentSession'
import { initialNavigation, navigationReducer } from './navigation'
import { useToast } from './toast'

export type WorkspaceTask = {
    note: Note
    task: NoteTask
}

/** A scheduled row, resolved to the note or card that owns it. */
export type UpcomingItem = {
    key: string
    entry: ScheduledEntry
    kind: 'task' | 'card'
    title: string
    subtitle: string
    noteId: string | null
    blockId: string | null
    boardId: string | null
    cardId: string | null
}

/** A card the board should open once it is on screen. */
export type CardReveal = {
    boardId: string
    cardId: string
    nonce: number
}

/** Where a card ends up after a drop. */
export type CardDropTarget = {
    boardId: string
    cardId: string
    toColumnId: string
    toIndex: number
}

/** A block the editor should scroll to once its note is on screen. */
export type RevealTarget = {
    noteId: string
    blockId: string
    nonce: number
}

type WorkspaceContextValue = {
    notes: Notes
    visibleNotes: Notes
    tags: Tags
    storage: StorageInfo | null
    loading: boolean
    error: string | null
    activeNote: Note | null
    boards: Boards
    activeBoard: Board | null
    view: NotesView
    activeTag: string | null
    search: string
    sort: NotesSort
    savedSearches: SavedSearches
    activeSavedSearchId: string | null
    setView: (view: NotesView) => Promise<void>
    setActiveTag: (tag: string | null) => Promise<void>
    setSearch: (value: string) => void
    setSort: (sort: NotesSort) => void
    applySavedSearch: (id: string) => Promise<void>
    createSavedSearch: (name: string) => Promise<SavedSearch>
    renameSavedSearch: (id: string, name: string) => Promise<void>
    deleteSavedSearch: (id: string) => Promise<void>
    clearSavedSearch: () => void
    openNote: (id: string) => Promise<boolean>
    openBoard: (id: string) => Promise<boolean>
    closeBoard: () => void
    createBoard: () => Promise<void>
    renameBoard: (id: string, title: string) => Promise<void>
    deleteBoard: (id: string) => Promise<void>
    updateBoard: (patch: BoardPatch) => Promise<Board>
    addColumn: (boardId: string, title: string) => Promise<void>
    renameColumn: (boardId: string, columnId: string, title: string) => Promise<void>
    deleteColumn: (boardId: string, columnId: string) => Promise<void>
    moveColumn: (boardId: string, columnId: string, toIndex: number) => Promise<void>
    addCard: (
        boardId: string,
        columnId: string,
        input: { title: string; description?: string; links?: BoardCardLink[] }
    ) => Promise<void>
    updateCard: (
        boardId: string,
        columnId: string,
        cardId: string,
        patch: Partial<Pick<BoardCard, 'title' | 'description' | 'links'>>
    ) => Promise<void>
    deleteCard: (boardId: string, columnId: string, cardId: string) => Promise<void>
    moveCard: (target: CardDropTarget) => Promise<void>
    /** Notes that link to this board, newest first. */
    backlinksForBoard: (id: string) => Note[]
    /** Opens the note, then asks the editor to scroll a block into view. */
    revealBlock: (noteId: string, blockId: string) => Promise<void>
    revealTarget: RevealTarget | null
    clearReveal: (nonce: number) => void
    /** Closes the note. False when pending edits could not be saved. */
    closeNote: () => Promise<boolean>
    createNote: () => Promise<void>
    previewNote: (id: string, patch: Partial<Pick<Note, 'title' | 'body'>>) => void
    updateNote: (patch: NotePatch) => Promise<Note>
    toggleFavorite: (id: string) => Promise<void>
    togglePinned: (id: string) => Promise<void>
    duplicateNote: (id: string) => Promise<void>
    copyNote: (id: string, format: NoteTransferFormat) => Promise<void>
    exportNote: (id: string, format: NoteTransferFormat) => Promise<void>
    bulkUpdate: (ids: string[], patch: Partial<NotePatch>) => Promise<number>
    bulkMoveToTrash: (ids: string[]) => Promise<void>
    bulkRestore: (ids: string[]) => Promise<void>
    bulkDelete: (ids: string[]) => Promise<void>
    backlinksFor: (id: string) => Note[]
    /** Saved versions of a note, newest first. */
    listHistory: (noteId: string) => Promise<NoteRevisions>
    restoreHistory: (noteId: string, revisionId: string) => Promise<Note | null>
    /** Due dates across checklist items and board cards. */
    scheduledEntries: ScheduledEntries
    upcomingItems: UpcomingItem[]
    scheduledForTask: (noteId: string, blockId: string) => ScheduledEntry | null
    scheduledForCard: (boardId: string, cardId: string) => ScheduledEntry | null
    setSchedule: (target: ScheduleTarget, input: ScheduleInput) => Promise<ScheduledEntry>
    removeSchedule: (target: ScheduleTarget) => Promise<void>
    /** Opens a board with one card's sheet already showing. */
    openBoardCard: (boardId: string, cardId: string) => Promise<void>
    cardReveal: CardReveal | null
    clearCardReveal: (nonce: number) => void
    tasks: WorkspaceTask[]
    toggleTask: (noteId: string, blockId: string, checked: boolean) => Promise<void>
    /** The save protocol shared with the open editor. */
    documentSession: DocumentSession
    moveToTrash: (id: string) => Promise<void>
    restoreNote: (id: string) => Promise<void>
    deleteNote: (id: string) => Promise<void>
    emptyTrash: () => Promise<void>
    createTag: (name: string) => Promise<Tag>
    renameTag: (oldName: string, nextName: string) => Promise<void>
    deleteTag: (name: string) => Promise<void>
    refresh: () => Promise<void>
    /** Save pending edits. Returns false when the editor could not save. */
    saveNow: () => Promise<boolean>
    flushNow: () => Promise<void>
    openSettings: () => void
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null)

/**
 * The part of the workspace that does not change with the library. Consumers
 * that only act (open a page, flush a save) subscribe here instead of
 * re-rendering on every note edit.
 */
type WorkspaceActions = {
    openNote: WorkspaceContextValue['openNote']
    openBoard: WorkspaceContextValue['openBoard']
    flushNow: WorkspaceContextValue['flushNow']
}

const WorkspaceActionsContext = createContext<WorkspaceActions | null>(null)

function matchesView(note: Note, view: NotesView): boolean {
    if (view === 'trash') return note.isInTrash
    if (view === 'favorites') return !note.isInTrash && note.isFavorite
    // The tasks view shares the library's pool; its list is a different
    // read of the same notes rather than a different set of notes.
    return !note.isInTrash
}

function isBlankNote(note: Note | null | undefined): boolean {
    return !!note && note.title.trim().length === 0 && isDocumentEmpty(note.body)
}

function byLastModified(a: Note, b: Note): number {
    return new Date(b.lastModified).getTime() - new Date(a.lastModified).getTime()
}

function byTitle(a: Note, b: Note): number {
    const aTitle = a.title.trim().toLowerCase()
    const bTitle = b.title.trim().toLowerCase()
    if (!aTitle && bTitle) return 1
    if (aTitle && !bTitle) return -1
    return aTitle.localeCompare(bTitle)
}

/** Ids for freshly made columns and cards, before the store confirms them. */
function localId(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID()
    }
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
}

export function WorkspaceProvider({
    children,
    onOpenSettings
}: {
    children: ReactNode
    onOpenSettings: () => void
}): JSX.Element {
    const { push, pushError } = useToast()

    const [notes, setNotes] = useState<Notes>([])
    const [boards, setBoards] = useState<Boards>([])
    const [tags, setTags] = useState<Tags>([])
    const [storage, setStorage] = useState<StorageInfo | null>(null)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)
    const [sort, setSortState] = useState<NotesSort>('updated')
    const [savedSearches, setSavedSearches] = useState<SavedSearches>([])
    const [scheduledEntries, setScheduledEntries] = useState<ScheduledEntries>([])
    const [revealTarget, setRevealTarget] = useState<RevealTarget | null>(null)
    const [cardReveal, setCardReveal] = useState<CardReveal | null>(null)

    const [navigation, dispatchNavigation] = useReducer(navigationReducer, initialNavigation)
    const { view, activeTag, search, activeSavedSearchId, activeBoardId, activeNoteId } = navigation
    const revealNonce = useRef(0)
    const cardRevealNonce = useRef(0)

    const notesRef = useRef(notes)
    const boardsRef = useRef(boards)
    const [documentSession] = useState(() => new DocumentSession())

    useEffect(() => {
        notesRef.current = notes
    }, [notes])

    /**
     * Boards change through queued mutations that must read the latest
     * snapshot immediately, so the ref is updated with the state instead of
     * one render later.
     */
    const applyBoards = useCallback((update: (current: Boards) => Boards): void => {
        boardsRef.current = update(boardsRef.current)
        setBoards(boardsRef.current)
    }, [])

    const storageInfo = useMemo<StorageInfo | null>(
        () => (storage ? { ...storage, noteCount: notes.length } : null),
        [notes.length, storage]
    )

    const refreshTaxonomy = useCallback(async (): Promise<void> => {
        try {
            const nextTags = await window.indigo.tags.list()
            setTags(nextTags)
        } catch (caught) {
            console.warn('[tags] could not refresh', caught)
        }
    }, [])

    const load = useCallback(async (): Promise<void> => {
        setLoading(true)

        // Load tags first: reading them may repair a corrupt file, and the
        // Storage health snapshot should describe the state that follows.
        // A broken tags file must never hide a readable notes folder.
        let nextTags: Tags = []
        try {
            nextTags = await window.indigo.tags.list()
        } catch (caught) {
            console.warn('[tags] could not load', caught)
            pushError(caught, 'Could not read your tags. They were left untouched.')
        }

        try {
            const [nextNotes, nextBoards, info, nextSavedSearches, nextSchedule] =
                await Promise.all([
                    window.indigo.notes.list(),
                    window.indigo.boards.list().catch(() => []),
                    window.indigo.storage.getInfo(),
                    window.indigo.savedSearches.list().catch(() => []),
                    window.indigo.schedule.list().catch(() => [])
                ])
            setNotes(nextNotes)
            applyBoards(() => nextBoards)
            setTags(nextTags)
            setStorage(info)
            setSavedSearches(nextSavedSearches)
            setScheduledEntries(nextSchedule)
            setError(null)
        } catch (caught) {
            setError(messageFromError(caught, 'Could not read your notes folder.'))
        } finally {
            setLoading(false)
        }
    }, [applyBoards, pushError])

    useEffect(() => {
        // The load is asynchronous; state only changes after the IPC round trip.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        void load()
    }, [load])

    const refresh = useCallback(async (): Promise<void> => {
        await load()
    }, [load])

    const saveNow = useCallback((): Promise<boolean> => documentSession.save(), [documentSession])

    const flushNow = useCallback(async (): Promise<void> => {
        if (!(await saveNow())) {
            throw new Error('The latest changes could not be saved.')
        }
    }, [saveNow])

    useEffect(() => {
        return window.indigo.app.onFlushRequest(flushNow)
    }, [flushNow])

    /**
     * Empty drafts are not notes. Before leaving a note, the freshly saved copy
     * is checked, so a note that only just received a title is kept.
     */
    const discardBlankNote = useCallback(
        async (id: string | null): Promise<void> => {
            if (!id) return

            try {
                const note = await window.indigo.notes.get(id)
                if (!note || note.isDraft !== true || !isBlankNote(note)) return

                await window.indigo.notes.delete(id)
                setNotes((current) => current.filter((entry) => entry.id !== id))
                dispatchNavigation({ type: 'note-removed', noteId: id })
            } catch (caught) {
                pushError(caught, 'Could not discard the empty note.')
            }
        },
        [pushError]
    )

    const openNote = useCallback(
        async (id: string): Promise<boolean> => {
            if (id === activeNoteId) return true
            // Never unmount an editor whose latest edit did not reach disk.
            if (!(await saveNow())) return false
            await discardBlankNote(activeNoteId)

            const target = notesRef.current.find((note) => note.id === id)
            dispatchNavigation({
                type: 'note-opened',
                noteId: id,
                inTrash: target?.isInTrash === true
            })
            return true
        },
        [activeNoteId, discardBlankNote, saveNow]
    )

    /**
     * A board is a page of its own, so opening one closes the note (and its
     * pending edit) first. Board edits are written on each change, so there is
     * no debounced save to flush here.
     */
    const openBoard = useCallback(
        async (id: string): Promise<boolean> => {
            if (!(await saveNow())) return false
            await discardBlankNote(activeNoteId)
            dispatchNavigation({ type: 'board-opened', boardId: id })
            return true
        },
        [activeNoteId, discardBlankNote, saveNow]
    )

    const closeBoard = useCallback((): void => {
        dispatchNavigation({ type: 'board-closed' })
    }, [])

    const openBoardCard = useCallback(
        async (boardId: string, cardId: string): Promise<void> => {
            // Opening also succeeds when the board is already on screen, so a
            // second click from the agenda reopens the same card.
            if (!(await openBoard(boardId))) return
            cardRevealNonce.current += 1
            setCardReveal({ boardId, cardId, nonce: cardRevealNonce.current })
        },
        [openBoard]
    )

    const clearCardReveal = useCallback((nonce: number): void => {
        setCardReveal((current) => (current && current.nonce === nonce ? null : current))
    }, [])

    const revealBlock = useCallback(
        async (noteId: string, blockId: string): Promise<void> => {
            // Opening also succeeds when the note is already on screen, so a
            // second click on the same task scrolls again.
            if (!(await openNote(noteId))) return
            revealNonce.current += 1
            setRevealTarget({ noteId, blockId, nonce: revealNonce.current })
        },
        [openNote]
    )

    const clearReveal = useCallback((nonce: number): void => {
        setRevealTarget((current) => (current && current.nonce === nonce ? null : current))
    }, [])

    const closeNote = useCallback(async (): Promise<boolean> => {
        if (!(await saveNow())) return false
        await discardBlankNote(activeNoteId)
        dispatchNavigation({ type: 'note-closed' })
        return true
    }, [activeNoteId, discardBlankNote, saveNow])

    const setView = useCallback(
        async (next: NotesView): Promise<void> => {
            if (!(await saveNow())) return
            await discardBlankNote(activeNoteId)

            const current = notesRef.current.find((note) => note.id === activeNoteId)
            dispatchNavigation({
                type: 'view-changed',
                view: next,
                activeNoteStillVisible: !current || matchesView(current, next)
            })
        },
        [activeNoteId, discardBlankNote, saveNow]
    )

    const setActiveTag = useCallback(
        async (tag: string | null): Promise<void> => {
            if (!(await saveNow())) return
            await discardBlankNote(activeNoteId)
            dispatchNavigation({ type: 'tag-chosen', tag })
        },
        [activeNoteId, discardBlankNote, saveNow]
    )

    const setSearch = useCallback((value: string): void => {
        dispatchNavigation({ type: 'search-changed', value })
    }, [])

    const setSort = useCallback((value: NotesSort): void => {
        setSortState(value)
    }, [])

    const clearSavedSearch = useCallback((): void => {
        dispatchNavigation({ type: 'search-cleared' })
    }, [])

    const applySavedSearch = useCallback(
        async (id: string): Promise<void> => {
            const saved = savedSearches.find((entry) => entry.id === id)
            if (!saved) return

            // Clicking the active saved search again is a gentle way back to
            // the whole library.
            if (activeSavedSearchId === id) {
                clearSavedSearch()
                return
            }

            if (!(await saveNow())) return
            await discardBlankNote(activeNoteId)

            dispatchNavigation({
                type: 'saved-search-applied',
                id: saved.id,
                query: saved.query
            })
        },
        [
            activeSavedSearchId,
            activeNoteId,
            clearSavedSearch,
            discardBlankNote,
            saveNow,
            savedSearches
        ]
    )

    const createSavedSearch = useCallback(
        async (name: string): Promise<SavedSearch> => {
            const query = search.trim()
            if (!query) throw new Error('Search for something first.')
            const created = await window.indigo.savedSearches.create(name, query)
            setSavedSearches((current) => [...current, created])
            dispatchNavigation({
                type: 'saved-search-created',
                id: created.id,
                query
            })
            push(`Saved “${created.name}”.`)
            return created
        },
        [push, search]
    )

    const renameSavedSearch = useCallback(
        async (id: string, name: string): Promise<void> => {
            const renamed = await window.indigo.savedSearches.rename(id, name)
            setSavedSearches((current) =>
                current.map((entry) => (entry.id === id ? renamed : entry))
            )
            push('Saved search renamed.')
        },
        [push]
    )

    const deleteSavedSearch = useCallback(
        async (id: string): Promise<void> => {
            await window.indigo.savedSearches.delete(id)
            setSavedSearches((current) => current.filter((entry) => entry.id !== id))
            dispatchNavigation({ type: 'saved-search-removed', id })
            push('Saved search deleted.')
        },
        [push]
    )

    const previewNote = useCallback(
        (id: string, patch: Partial<Pick<Note, 'title' | 'body'>>): void => {
            setNotes((current) =>
                current.map((note) => (note.id === id ? { ...note, ...patch } : note))
            )
        },
        []
    )

    const updateNote = useCallback(
        async (patch: NotePatch): Promise<Note> => {
            const updated = await window.indigo.notes.update(patch)
            setNotes((current) => current.map((note) => (note.id === updated.id ? updated : note)))
            if (patch.tags !== undefined) void refreshTaxonomy()
            return updated
        },
        [refreshTaxonomy]
    )

    const createNote = useCallback(async (): Promise<void> => {
        try {
            if (!(await saveNow())) return
            await discardBlankNote(activeNoteId)
            const favorite = view === 'favorites' && !activeTag
            const created = await window.indigo.notes.create({
                isFavorite: favorite,
                tags: activeTag ? [activeTag] : []
            })

            setNotes((current) => [created, ...current])
            dispatchNavigation({
                type: 'note-created',
                noteId: created.id,
                fromTrash: view === 'trash'
            })
            void refreshTaxonomy()
        } catch (caught) {
            pushError(caught, 'Could not create a new note.')
        }
    }, [activeNoteId, activeTag, discardBlankNote, refreshTaxonomy, saveNow, view, pushError])

    const toggleFavorite = useCallback(
        async (id: string): Promise<void> => {
            const note = notesRef.current.find((entry) => entry.id === id)
            if (!note) return
            try {
                await updateNote({ id, isFavorite: !note.isFavorite })
            } catch (caught) {
                pushError(caught, 'Could not update that note.')
            }
        },
        [updateNote, pushError]
    )

    const togglePinned = useCallback(
        async (id: string): Promise<void> => {
            const note = notesRef.current.find((entry) => entry.id === id)
            if (!note) return
            try {
                await updateNote({ id, isPinned: !note.isPinned })
            } catch (caught) {
                pushError(caught, 'Could not update that note.')
            }
        },
        [updateNote, pushError]
    )

    const duplicateNote = useCallback(
        async (id: string): Promise<void> => {
            try {
                if (!(await saveNow())) return
                const current = await window.indigo.notes.get(id)
                if (isBlankNote(current)) return

                const duplicate = await window.indigo.notes.duplicate(id)
                setNotes((current) => [duplicate, ...current])
                dispatchNavigation({ type: 'note-duplicated', noteId: duplicate.id })
                push('Note duplicated.')
            } catch (caught) {
                pushError(caught, 'Could not duplicate that note.')
            }
        },
        [saveNow, push, pushError]
    )

    const copyNote = useCallback(
        async (id: string, format: NoteTransferFormat): Promise<void> => {
            try {
                // Copy reads the document, not the in-memory draft, so a copy
                // taken right after typing still contains the last keystrokes.
                if (notesRef.current.find((entry) => entry.id === id)) {
                    if (!(await saveNow())) return
                }
                const note = await window.indigo.notes.get(id)
                if (!note) return

                const text = noteToText(note)
                const payload =
                    format === 'markdown'
                        ? noteToMarkdown(note)
                        : format === 'html'
                          ? noteToHTMLFragment(note)
                          : text

                if (!payload.trim()) {
                    push('Nothing to copy yet.')
                    return
                }

                if (
                    format === 'html' &&
                    typeof ClipboardItem !== 'undefined' &&
                    navigator.clipboard.write
                ) {
                    await navigator.clipboard.write([
                        new ClipboardItem({
                            'text/html': new Blob([payload], { type: 'text/html' }),
                            'text/plain': new Blob([text], { type: 'text/plain' })
                        })
                    ])
                } else {
                    await navigator.clipboard.writeText(payload)
                }
                push(`Note copied as ${transferLabel(format)}.`)
            } catch (caught) {
                pushError(caught, 'Could not copy this note.')
            }
        },
        [push, pushError, saveNow]
    )

    const exportNote = useCallback(
        async (id: string, format: NoteTransferFormat): Promise<void> => {
            try {
                // Export reads the note from disk; make the last edit real first.
                if (notesRef.current.find((entry) => entry.id === id)) {
                    if (!(await saveNow())) return
                }
                const result: NoteExport = await window.indigo.notes.exportNote(id, format)
                push(`“${result.filename}” is in your downloads folder.`)
            } catch (caught) {
                pushError(caught, 'Could not export that note.')
            }
        },
        [saveNow, push, pushError]
    )

    const bulkUpdate = useCallback(
        async (ids: string[], patch: Partial<NotePatch>): Promise<number> => {
            if (ids.length === 0) return 0
            if (!(await saveNow())) return 0

            let updated = 0
            let firstError: unknown = null

            for (const id of ids) {
                try {
                    const next = await window.indigo.notes.update({ ...patch, id })
                    setNotes((current) => current.map((note) => (note.id === id ? next : note)))
                    updated += 1
                } catch (caught) {
                    firstError ??= caught
                }
            }

            if (patch.tags !== undefined) void refreshTaxonomy()
            if (updated > 0) push(`${countLabel(updated, 'note')} updated.`)
            if (firstError) pushError(firstError, 'Some notes could not be updated.')
            return updated
        },
        [push, pushError, refreshTaxonomy, saveNow]
    )

    const bulkMoveToTrash = useCallback(
        async (ids: string[]): Promise<void> => {
            if (ids.length === 0) return
            if (!(await saveNow())) return
            if (activeNoteId && ids.includes(activeNoteId)) {
                if (!(await closeNote())) return
            }

            let moved = 0
            let removed = 0
            let firstError: unknown = null

            for (const id of ids) {
                try {
                    const current = await window.indigo.notes.get(id)
                    if (!current) continue

                    if (isBlankNote(current)) {
                        await window.indigo.notes.delete(id)
                        setNotes((notes) => notes.filter((note) => note.id !== id))
                        removed += 1
                        continue
                    }

                    const next = await window.indigo.notes.update({
                        id,
                        isInTrash: true,
                        isFavorite: false
                    })
                    setNotes((notes) => notes.map((note) => (note.id === id ? next : note)))
                    moved += 1
                } catch (caught) {
                    firstError ??= caught
                }
            }

            const parts: string[] = []
            if (moved > 0) parts.push(`${countLabel(moved, 'note')} moved to trash`)
            if (removed > 0) parts.push(`${countLabel(removed, 'empty draft')} discarded`)
            push(parts.length > 0 ? `${parts.join('; ')}.` : 'Nothing to move.')
            if (firstError) pushError(firstError, 'Some notes could not be moved.')
        },
        [activeNoteId, closeNote, push, pushError, saveNow]
    )

    const bulkRestore = useCallback(
        async (ids: string[]): Promise<void> => {
            if (ids.length === 0) return
            if (!(await saveNow())) return

            let restored = 0
            let firstError: unknown = null

            for (const id of ids) {
                try {
                    const next = await window.indigo.notes.update({ id, isInTrash: false })
                    setNotes((notes) => notes.map((note) => (note.id === id ? next : note)))
                    restored += 1
                } catch (caught) {
                    firstError ??= caught
                }
            }

            if (restored > 0) {
                dispatchNavigation({ type: 'notes-restored' })
                push(`${countLabel(restored, 'note')} restored.`)
            }
            if (firstError) pushError(firstError, 'Some notes could not be restored.')
        },
        [push, pushError, saveNow]
    )

    const bulkDelete = useCallback(
        async (ids: string[]): Promise<void> => {
            if (ids.length === 0) return

            let deleted = 0
            let firstError: unknown = null

            for (const id of ids) {
                try {
                    await window.indigo.notes.delete(id)
                    setNotes((notes) => notes.filter((note) => note.id !== id))
                    dispatchNavigation({ type: 'note-removed', noteId: id })
                    deleted += 1
                } catch (caught) {
                    firstError ??= caught
                }
            }

            if (deleted > 0) push(`${countLabel(deleted, 'note')} deleted permanently.`)
            if (firstError) pushError(firstError, 'Some notes could not be deleted.')
        },
        [push, pushError]
    )

    const toggleTask = useCallback(
        async (noteId: string, blockId: string, checked: boolean): Promise<void> => {
            try {
                // While a note is open the editor owns its document. Toggle the
                // block there so the note stays open and the change joins the
                // undo stack; its autosave writes the body to disk.
                if (activeNoteId === noteId) {
                    if (documentSession.toggleTask(noteId, blockId, checked)) return
                    // No live editor yet: fall back to closing, which flushes
                    // the pending edit before the patch.
                    if (!(await closeNote())) return
                }

                const note = notesRef.current.find((entry) => entry.id === noteId)
                if (!note) return

                const body = setTaskChecked(note.body, blockId, checked)
                // A body without that block is stale state, not an error.
                if (!body) return

                await window.indigo.notes.update({ id: noteId, body })
                setNotes((current) =>
                    current.map((entry) =>
                        entry.id === noteId
                            ? { ...entry, body, lastModified: new Date().toISOString() }
                            : entry
                    )
                )
            } catch (caught) {
                pushError(caught, 'Could not update that task.')
            }
        },
        [activeNoteId, closeNote, documentSession, pushError]
    )

    /* ---------------------------------------------------------------- */
    /* Version history                                                  */
    /* ---------------------------------------------------------------- */

    const listHistory = useCallback(
        (noteId: string): Promise<NoteRevisions> => window.indigo.history.list(noteId),
        []
    )

    const restoreHistory = useCallback(
        async (noteId: string, revisionId: string): Promise<Note | null> => {
            try {
                const restored = await window.indigo.history.restore(noteId, revisionId)
                if (!restored) {
                    pushError(
                        new Error('That version is no longer available.'),
                        'Could not restore that version.'
                    )
                    return null
                }

                setNotes((current) =>
                    current.map((note) => (note.id === restored.id ? restored : note))
                )
                push('Version restored.')
                return restored
            } catch (caught) {
                pushError(caught, 'Could not restore that version.')
                return null
            }
        },
        [push, pushError]
    )

    /* ---------------------------------------------------------------- */
    /* Due dates                                                        */
    /* ---------------------------------------------------------------- */

    const scheduledForTask = useCallback(
        (noteId: string, blockId: string): ScheduledEntry | null =>
            scheduledEntries.find(
                (entry) =>
                    entry.target.kind === 'task' &&
                    entry.target.noteId === noteId &&
                    entry.target.blockId === blockId
            ) ?? null,
        [scheduledEntries]
    )

    const scheduledForCard = useCallback(
        (boardId: string, cardId: string): ScheduledEntry | null =>
            scheduledEntries.find(
                (entry) =>
                    entry.target.kind === 'card' &&
                    entry.target.boardId === boardId &&
                    entry.target.cardId === cardId
            ) ?? null,
        [scheduledEntries]
    )

    const setSchedule = useCallback(
        async (target: ScheduleTarget, input: ScheduleInput): Promise<ScheduledEntry> => {
            try {
                const entry = await window.indigo.schedule.upsert(target, input)
                setScheduledEntries((current) => [
                    ...current.filter((item) => item.id !== entry.id),
                    entry
                ])
                push('Due date saved.')
                return entry
            } catch (caught) {
                pushError(caught, 'Could not save that due date.')
                throw caught
            }
        },
        [push, pushError]
    )

    const removeSchedule = useCallback(
        async (target: ScheduleTarget): Promise<void> => {
            try {
                await window.indigo.schedule.remove(target)
                setScheduledEntries((current) =>
                    current.filter((entry) => !sameTarget(entry.target, target))
                )
                push('Due date removed.')
            } catch (caught) {
                pushError(caught, 'Could not remove that due date.')
            }
        },
        [push, pushError]
    )

    const moveToTrash = useCallback(
        async (id: string): Promise<void> => {
            try {
                if (!(await saveNow())) return
                const current = await window.indigo.notes.get(id)

                // A blank draft never reaches the trash; there is nothing to keep.
                if (isBlankNote(current)) {
                    await window.indigo.notes.delete(id)
                    setNotes((notes) => notes.filter((entry) => entry.id !== id))
                    dispatchNavigation({ type: 'note-removed', noteId: id })
                    return
                }

                await updateNote({ id, isInTrash: true, isFavorite: false })
                dispatchNavigation({ type: 'note-removed', noteId: id })
                push('Note moved to trash.', {
                    action: {
                        label: 'Undo',
                        run: async () => {
                            try {
                                await updateNote({ id, isInTrash: false })
                                push('Note restored.')
                            } catch (caught) {
                                pushError(caught, 'Could not restore that note.')
                            }
                        }
                    }
                })
            } catch (caught) {
                pushError(caught, 'Could not move that note to trash.')
            }
        },
        [saveNow, updateNote, push, pushError]
    )

    const restoreNote = useCallback(
        async (id: string): Promise<void> => {
            try {
                if (!(await saveNow())) return
                await updateNote({ id, isInTrash: false })
                dispatchNavigation({ type: 'note-restored', noteId: id })
                push('Note restored to all notes.')
            } catch (caught) {
                pushError(caught, 'Could not restore that note.')
            }
        },
        [saveNow, updateNote, push, pushError]
    )

    const deleteNote = useCallback(
        async (id: string): Promise<void> => {
            try {
                await window.indigo.notes.delete(id)
                setNotes((current) => current.filter((note) => note.id !== id))
                dispatchNavigation({ type: 'note-removed', noteId: id })
                push('Note deleted permanently.')
            } catch (caught) {
                pushError(caught, 'Could not delete that note.')
            }
        },
        [push, pushError]
    )

    const emptyTrash = useCallback(async (): Promise<void> => {
        try {
            const removed = await window.indigo.notes.emptyTrash()
            setNotes((current) => current.filter((note) => !note.isInTrash))
            const openNote = notesRef.current.find((entry) => entry.id === activeNoteId)
            if (openNote?.isInTrash) {
                dispatchNavigation({ type: 'note-removed', noteId: openNote.id })
            }
            push(
                removed > 0
                    ? `${countLabel(removed, 'note')} removed from trash.`
                    : 'Trash is already empty.'
            )
        } catch (caught) {
            pushError(caught, 'Could not empty the trash.')
        }
    }, [activeNoteId, push, pushError])

    const createTag = useCallback(async (name: string): Promise<Tag> => {
        const tag = await window.indigo.tags.create(name)
        setTags((current) =>
            current.some((entry) => sameTag(entry.name, tag.name)) ? current : [...current, tag]
        )
        return tag
    }, [])

    const renameTag = useCallback(
        async (oldName: string, nextName: string): Promise<void> => {
            const tag = await window.indigo.tags.rename(oldName, nextName)
            const nextNotes = await window.indigo.notes.list()

            setNotes(nextNotes)
            setTags((current) =>
                current.map((entry) =>
                    sameTag(entry.name, oldName) ? { ...entry, name: tag.name } : entry
                )
            )
            dispatchNavigation({ type: 'tag-renamed', from: oldName, to: tag.name })
            push('Tag renamed.')
        },
        [push]
    )

    const deleteTag = useCallback(
        async (name: string): Promise<void> => {
            await window.indigo.tags.delete(name)
            const nextNotes = await window.indigo.notes.list()

            setNotes(nextNotes)
            setTags((current) => current.filter((entry) => !sameTag(entry.name, name)))
            dispatchNavigation({ type: 'tag-deleted', name })
            push('Tag deleted.')
        },
        [push]
    )

    /* ---------------------------------------------------------------- */
    /* Boards                                                           */
    /* ---------------------------------------------------------------- */

    const commitBoard = useCallback(
        (next: Board): void => {
            applyBoards((current) => current.map((board) => (board.id === next.id ? next : board)))
        },
        [applyBoards]
    )

    const updateBoard = useCallback(
        async (patch: BoardPatch): Promise<Board> => {
            const updated = await window.indigo.boards.update(patch)
            commitBoard(updated)
            return updated
        },
        [commitBoard]
    )

    const createBoard = useCallback(async (): Promise<void> => {
        try {
            if (!(await saveNow())) return
            await discardBlankNote(activeNoteId)
            const created = await window.indigo.boards.create({})
            applyBoards((current) => [created, ...current])
            dispatchNavigation({ type: 'board-created', boardId: created.id })
            push('Board created.')
        } catch (caught) {
            pushError(caught, 'Could not create a new board.')
        }
    }, [activeNoteId, applyBoards, discardBlankNote, push, pushError, saveNow])

    const renameBoard = useCallback(
        async (id: string, title: string): Promise<void> => {
            try {
                await updateBoard({ id, title })
            } catch (caught) {
                pushError(caught, 'Could not rename that board.')
            }
        },
        [updateBoard, pushError]
    )

    const deleteBoard = useCallback(
        async (id: string): Promise<void> => {
            try {
                await window.indigo.boards.delete(id)
                applyBoards((current) => current.filter((board) => board.id !== id))
                dispatchNavigation({ type: 'board-removed', boardId: id })
                push('Board deleted.')
            } catch (caught) {
                pushError(caught, 'Could not delete that board.')
            }
        },
        [applyBoards, push, pushError]
    )

    /** Board mutations run one at a time per board, so each reads the previous result. */
    const boardQueues = useRef(new Map<string, Promise<void>>())

    const mutateBoard = useCallback(
        (boardId: string, mutate: (board: Board) => BoardColumn[] | null): Promise<void> => {
            const previous = boardQueues.current.get(boardId) ?? Promise.resolve()
            const next = previous
                .catch(() => undefined)
                .then(async () => {
                    const board = boardsRef.current.find((entry) => entry.id === boardId)
                    if (!board) return

                    const columns = mutate(board)
                    if (!columns) return

                    try {
                        await updateBoard({ id: boardId, columns })
                    } catch (caught) {
                        pushError(caught, 'Could not save that board.')
                    }
                })

            boardQueues.current.set(boardId, next)
            return next
        },
        [updateBoard, pushError]
    )

    const addColumn = useCallback(
        (boardId: string, title: string): Promise<void> => {
            const column: BoardColumn = {
                id: localId(),
                title: title.trim() || 'Column',
                cards: []
            }
            return mutateBoard(boardId, (board) => insertColumn(board.columns, column))
        },
        [mutateBoard]
    )

    const renameColumn = useCallback(
        (boardId: string, columnId: string, title: string): Promise<void> =>
            mutateBoard(boardId, (board) =>
                renameColumnInColumns(board.columns, columnId, title.trim() || 'Column')
            ),
        [mutateBoard]
    )

    const deleteColumn = useCallback(
        (boardId: string, columnId: string): Promise<void> =>
            mutateBoard(boardId, (board) => removeColumn(board.columns, columnId)),
        [mutateBoard]
    )

    const moveColumn = useCallback(
        (boardId: string, columnId: string, toIndex: number): Promise<void> =>
            mutateBoard(boardId, (board) => {
                const columns = moveColumnInColumns(board.columns, columnId, toIndex)
                return columns === board.columns ? null : columns
            }),
        [mutateBoard]
    )

    const addCard = useCallback(
        (
            boardId: string,
            columnId: string,
            input: { title: string; description?: string; links?: BoardCardLink[] }
        ): Promise<void> => {
            const card: BoardCard = {
                id: localId(),
                title: input.title.trim(),
                description: input.description ?? '',
                links: input.links ?? [],
                createdAt: new Date().toISOString()
            }
            return mutateBoard(boardId, (board) => insertCard(board.columns, columnId, card))
        },
        [mutateBoard]
    )

    const updateCard = useCallback(
        (
            boardId: string,
            columnId: string,
            cardId: string,
            patch: Partial<Pick<BoardCard, 'title' | 'description' | 'links'>>
        ): Promise<void> =>
            mutateBoard(boardId, (board) =>
                updateCardInColumns(board.columns, columnId, cardId, patch)
            ),
        [mutateBoard]
    )

    const deleteCard = useCallback(
        (boardId: string, columnId: string, cardId: string): Promise<void> =>
            mutateBoard(boardId, (board) => removeCard(board.columns, columnId, cardId)),
        [mutateBoard]
    )

    const moveCard = useCallback(
        ({ boardId, cardId, toColumnId, toIndex }: CardDropTarget): Promise<void> =>
            mutateBoard(boardId, (board) => {
                const columns = moveCardInColumns(board.columns, cardId, toColumnId, toIndex)
                return columns === board.columns ? null : columns
            }),
        [mutateBoard]
    )

    const visibleNotes = useMemo(() => {
        const parsed = parseSearch(search)
        let pool = notes.filter((note) => matchesView(note, view))

        if (activeTag) {
            pool = pool.filter((note) => note.tags.some((tag) => sameTag(tag, activeTag)))
        }

        if (parsed.conditions.length > 0) {
            pool = pool.filter((note) => noteMatchesSearch(note, parsed))
        }

        const byOrder = sort === 'title' ? byTitle : byLastModified

        return [...pool].sort((a, b) => {
            // Pins hold their ground in every sort and every view. A pinned
            // group keeps its normal ordering inside itself.
            if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1
            return byOrder(a, b)
        })
    }, [notes, view, activeTag, search, sort])

    /**
     * Backlinks are derived from the saved documents, not stored twice. A note
     * that links to a shared page cannot get out of step with the link itself.
     */
    const backlinksByNote = useMemo(() => {
        const map = new Map<string, Note[]>()

        for (const note of notes) {
            if (note.isInTrash) continue
            for (const targetId of extractNoteLinkIds(note.body)) {
                const list = map.get(targetId)
                if (!list) {
                    map.set(targetId, [note])
                } else if (!list.some((entry) => entry.id === note.id)) {
                    list.push(note)
                }
            }
        }

        for (const list of map.values()) list.sort(byLastModified)
        return map
    }, [notes])

    const backlinksFor = useCallback(
        (id: string): Note[] => backlinksByNote.get(id) ?? [],
        [backlinksByNote]
    )

    /** The same derivation for boards, so a board can show what points at it. */
    const backlinksByBoard = useMemo(() => {
        const map = new Map<string, Note[]>()
        for (const note of notes) {
            if (note.isInTrash) continue
            for (const targetId of extractBoardLinkIds(note.body)) {
                const list = map.get(targetId)
                if (!list) {
                    map.set(targetId, [note])
                } else if (!list.some((entry) => entry.id === note.id)) {
                    list.push(note)
                }
            }
        }
        for (const list of map.values()) list.sort(byLastModified)
        return map
    }, [notes])

    const backlinksForBoard = useCallback(
        (id: string): Note[] => backlinksByBoard.get(id) ?? [],
        [backlinksByBoard]
    )

    /**
     * Every checkbox in the library in one list. Notes go newest first so a
     * fresh checklist shows up at the top; done items sink within their note.
     */
    const tasks = useMemo<WorkspaceTask[]>(() => {
        const pool = notes.filter((note) => !note.isInTrash).sort(byLastModified)
        const collected: WorkspaceTask[] = []
        for (const note of pool) {
            for (const task of extractTasks(note.body)) {
                collected.push({ note, task })
            }
        }

        return collected.sort((a, b) => {
            if (a.task.checked !== b.task.checked) return a.task.checked ? 1 : -1
            return 0
        })
    }, [notes])

    /**
     * Scheduled rows are resolved against the library on every read. A task
     * whose block was removed, a task already ticked, or a card whose board
     * was deleted simply falls out of the view instead of showing stale rows.
     */
    const upcomingItems = useMemo<UpcomingItem[]>(() => {
        const notesById = new Map(notes.map((note) => [note.id, note]))
        const items: UpcomingItem[] = []

        for (const entry of scheduledEntries) {
            const target = entry.target
            if (target.kind === 'task') {
                const note = notesById.get(target.noteId)
                if (!note || note.isInTrash) continue
                const task = extractTasks(note.body).find(
                    (candidate) => candidate.blockId === target.blockId
                )
                if (!task || task.checked) continue

                items.push({
                    key: entry.id,
                    entry,
                    kind: 'task',
                    title: task.text,
                    subtitle: note.title.trim() || 'Untitled note',
                    noteId: note.id,
                    blockId: task.blockId,
                    boardId: null,
                    cardId: null
                })
                continue
            }

            const board = boards.find((candidate) => candidate.id === target.boardId)
            if (!board) continue
            const found = findCard(board, target.cardId)
            if (!found) continue

            items.push({
                key: entry.id,
                entry,
                kind: 'card',
                title: found.card.title,
                subtitle: board.title.trim() || 'Untitled board',
                noteId: null,
                blockId: null,
                boardId: board.id,
                cardId: found.card.id
            })
        }

        return items.sort(
            (a, b) => dueAt(a.entry.dueDate, a.entry.time) - dueAt(b.entry.dueDate, b.entry.time)
        )
    }, [boards, notes, scheduledEntries])

    const activeNote = useMemo(() => {
        const note = notes.find((entry) => entry.id === activeNoteId)
        if (!note) return null
        if (view === 'trash') return note.isInTrash ? note : null
        return note.isInTrash ? null : note
    }, [notes, activeNoteId, view])

    const activeBoard = useMemo(
        () => boards.find((board) => board.id === activeBoardId) ?? null,
        [activeBoardId, boards]
    )

    const value = useMemo<WorkspaceContextValue>(
        () => ({
            notes,
            visibleNotes,
            tags,
            boards,
            storage: storageInfo,
            loading,
            error,
            activeNote,
            activeBoard,
            view,
            activeTag,
            search,
            sort,
            savedSearches,
            activeSavedSearchId,
            tasks,
            setView,
            setActiveTag,
            setSearch,
            setSort,
            applySavedSearch,
            createSavedSearch,
            renameSavedSearch,
            deleteSavedSearch,
            clearSavedSearch,
            openNote,
            openBoard,
            closeBoard,
            createBoard,
            renameBoard,
            deleteBoard,
            updateBoard,
            addColumn,
            renameColumn,
            deleteColumn,
            moveColumn,
            addCard,
            updateCard,
            deleteCard,
            moveCard,
            backlinksForBoard,
            revealBlock,
            revealTarget,
            clearReveal,
            closeNote,
            createNote,
            previewNote,
            updateNote,
            toggleFavorite,
            togglePinned,
            duplicateNote,
            copyNote,
            exportNote,
            bulkUpdate,
            bulkMoveToTrash,
            bulkRestore,
            bulkDelete,
            backlinksFor,
            listHistory,
            restoreHistory,
            scheduledEntries,
            upcomingItems,
            scheduledForTask,
            scheduledForCard,
            setSchedule,
            removeSchedule,
            openBoardCard,
            cardReveal,
            clearCardReveal,
            toggleTask,
            moveToTrash,
            restoreNote,
            deleteNote,
            emptyTrash,
            createTag,
            renameTag,
            deleteTag,
            refresh,
            saveNow,
            flushNow,
            documentSession,
            openSettings: onOpenSettings
        }),
        [
            notes,
            visibleNotes,
            tags,
            boards,
            activeBoard,
            storageInfo,
            loading,
            error,
            activeNote,
            view,
            activeTag,
            search,
            sort,
            savedSearches,
            activeSavedSearchId,
            tasks,
            setView,
            setActiveTag,
            setSearch,
            setSort,
            applySavedSearch,
            createSavedSearch,
            renameSavedSearch,
            deleteSavedSearch,
            clearSavedSearch,
            openNote,
            openBoard,
            closeBoard,
            createBoard,
            renameBoard,
            deleteBoard,
            updateBoard,
            addColumn,
            renameColumn,
            deleteColumn,
            moveColumn,
            addCard,
            updateCard,
            deleteCard,
            moveCard,
            backlinksForBoard,
            revealBlock,
            revealTarget,
            clearReveal,
            closeNote,
            createNote,
            previewNote,
            updateNote,
            toggleFavorite,
            togglePinned,
            duplicateNote,
            copyNote,
            exportNote,
            bulkUpdate,
            bulkMoveToTrash,
            bulkRestore,
            bulkDelete,
            backlinksFor,
            listHistory,
            restoreHistory,
            scheduledEntries,
            upcomingItems,
            scheduledForTask,
            scheduledForCard,
            setSchedule,
            removeSchedule,
            openBoardCard,
            cardReveal,
            clearCardReveal,
            toggleTask,
            moveToTrash,
            restoreNote,
            deleteNote,
            emptyTrash,
            createTag,
            renameTag,
            deleteTag,
            refresh,
            saveNow,
            flushNow,
            documentSession,
            onOpenSettings
        ]
    )

    const actions = useMemo<WorkspaceActions>(
        () => ({ openNote, openBoard, flushNow }),
        [openNote, openBoard, flushNow]
    )

    return (
        <WorkspaceContext.Provider value={value}>
            <WorkspaceActionsContext.Provider value={actions}>
                {children}
            </WorkspaceActionsContext.Provider>
        </WorkspaceContext.Provider>
    )
}

export function useWorkspace(): WorkspaceContextValue {
    const context = useContext(WorkspaceContext)
    if (!context) throw new Error('useWorkspace must be used inside WorkspaceProvider')
    return context
}

export function useWorkspaceActions(): WorkspaceActions {
    const context = useContext(WorkspaceActionsContext)
    if (!context) throw new Error('useWorkspaceActions must be used inside WorkspaceProvider')
    return context
}
