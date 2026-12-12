import { Menu, MenuButton, MenuItem, MenuItems, MenuSeparator } from '@headlessui/react'
import { ArrowUpDown, Check, ListChecks, Pin, Plus, RotateCcw, Star, Trash2, X } from 'lucide-react'
import { useMemo, useState, type JSX } from 'react'
import type { Note, NotesView } from '../../../../shared/model/note'
import { countLabel } from '../../lib/format'
import { viewName } from '../../lib/labels'
import { useWorkspace } from '../../state/workspace'
import ConfirmDialog from '../ConfirmDialog'
import NoteRow from './NoteRow'
import TasksList from './TasksList'
import UpcomingList from './UpcomingList'

function inView(note: Note, view: NotesView): boolean {
    if (view === 'trash') return note.isInTrash
    if (view === 'favorites') return !note.isInTrash && note.isFavorite
    return !note.isInTrash
}

export default function NotesPanel(): JSX.Element {
    const {
        notes,
        visibleNotes,
        loading,
        error,
        view,
        activeTag,
        search,
        sort,
        savedSearches,
        activeSavedSearchId,
        tasks,
        upcomingItems,
        setSort,
        setView,
        setSearch,
        setActiveTag,
        createNote,
        emptyTrash,
        bulkUpdate,
        bulkMoveToTrash,
        bulkRestore,
        bulkDelete,
        refresh
    } = useWorkspace()
    const [confirmEmpty, setConfirmEmpty] = useState(false)
    const [confirmBulkDelete, setConfirmBulkDelete] = useState(false)
    const [selectionMode, setSelectionMode] = useState(false)
    const [selectedIds, setSelectedIds] = useState<string[]>([])
    const [lastSelectedId, setLastSelectedId] = useState<string | null>(null)
    const isTasks = view === 'tasks'
    const isUpcoming = view === 'upcoming'

    const openTasks = useMemo(() => tasks.filter((entry) => !entry.task.checked).length, [tasks])
    const dueCount = upcomingItems.length

    // A selection belongs to the list it was made in. Changing the view, the
    // tag, or the search starts a new list, so the old checkboxes go away.
    // Adjusting during render is React's recommended way to reset state when
    // a prop or query changes, without a second render pass.
    const selectionContext = `${view}\u0000${activeTag ?? ''}\u0000${search}\u0000${
        activeSavedSearchId ?? ''
    }`
    const [selectionContextKey, setSelectionContextKey] = useState(selectionContext)

    if (selectionContextKey !== selectionContext) {
        setSelectionContextKey(selectionContext)
        setSelectionMode(false)
        setSelectedIds([])
        setLastSelectedId(null)
    }

    // Notes can disappear underneath a selection (deleted in the editor, or
    // by another action). The list only ever acts on rows that still exist.
    const liveSelectedIds = useMemo(
        () => selectedIds.filter((id) => notes.some((note) => note.id === id)),
        [notes, selectedIds]
    )

    const toggleSelectionMode = (): void => {
        setSelectionMode((current) => {
            if (current) setSelectedIds([])
            return !current
        })
        setLastSelectedId(null)
    }

    const toggleSelected = (id: string, shiftKey = false): void => {
        const order = visibleNotes.map((note) => note.id)
        setSelectedIds((current) => {
            let next: string[]

            if (shiftKey && lastSelectedId) {
                const from = order.indexOf(lastSelectedId)
                const to = order.indexOf(id)
                if (from !== -1 && to !== -1) {
                    const [start, end] = from < to ? [from, to] : [to, from]
                    next = Array.from(new Set([...current, ...order.slice(start, end + 1)]))
                } else {
                    next = current.includes(id)
                        ? current.filter((entry) => entry !== id)
                        : [...current, id]
                }
            } else {
                next = current.includes(id)
                    ? current.filter((entry) => entry !== id)
                    : [...current, id]
            }

            return next
        })
        setLastSelectedId(id)
    }

    const selectAllVisible = (): void => {
        setSelectedIds(visibleNotes.map((note) => note.id))
        setLastSelectedId(null)
    }

    const runBulk = async (action: () => Promise<unknown>): Promise<void> => {
        await action()
        setSelectedIds([])
        setLastSelectedId(null)
    }

    const baseCount = useMemo(
        () =>
            notes.filter(
                (note) =>
                    inView(note, view) &&
                    (!activeTag ||
                        note.tags.some((tag) => tag.toLowerCase() === activeTag.toLowerCase()))
            ).length,
        [activeTag, notes, view]
    )

    const activeSavedSearch = savedSearches.find((entry) => entry.id === activeSavedSearchId)
    const heading = activeTag ?? activeSavedSearch?.name ?? viewName(view)
    const query = search.trim()

    const selectedNotes = visibleNotes.filter((note) => liveSelectedIds.includes(note.id))
    const allSelected = visibleNotes.length > 0 && liveSelectedIds.length === visibleNotes.length
    const allFavorite = selectedNotes.length > 0 && selectedNotes.every((note) => note.isFavorite)
    const allPinned = selectedNotes.length > 0 && selectedNotes.every((note) => note.isPinned)

    const subtitle =
        loading && notes.length === 0
            ? 'Reading your notes…'
            : isTasks
              ? countLabel(openTasks, 'open task', 'open tasks')
              : isUpcoming
                ? countLabel(dueCount, 'scheduled item')
                : query
                  ? `${countLabel(visibleNotes.length, 'result')} for “${query}”`
                  : activeTag
                    ? `${countLabel(baseCount, 'note')} tagged`
                    : view === 'favorites'
                      ? `${countLabel(baseCount, 'note')} starred`
                      : view === 'trash'
                        ? `${countLabel(baseCount, 'note')} in trash`
                        : countLabel(baseCount, 'note')

    const empty = ((): {
        title: string
        body: string
        action?: { label: string; run: () => void }
    } => {
        if (query) {
            return {
                title: `No matches for “${query}”`,
                body: 'Try another word, or clear the search to see everything again.',
                action: { label: 'Clear search', run: () => setSearch('') }
            }
        }

        if (activeTag) {
            return {
                title: `Nothing tagged “${activeTag}” yet`,
                body: 'Add this tag to a note, or clear the filter to see the rest of your library.',
                action: { label: 'Clear filter', run: () => void setActiveTag(null) }
            }
        }

        if (view === 'trash') {
            return {
                title: 'Trash is empty',
                body: 'Notes you move to the trash will wait here until you remove them.'
            }
        }

        if (view === 'favorites') {
            return {
                title: 'No favorites yet',
                body: 'Star the notes you want to keep close and they will collect here.',
                action: { label: 'Browse all notes', run: () => void setView('all') }
            }
        }

        return {
            title: 'No notes yet',
            body: 'A blank page is waiting. Everything you write is saved on this computer.',
            action: { label: 'Create your first note', run: () => void createNote() }
        }
    })()

    return (
        <aside className="notes-panel" aria-label="Notes">
            <header className="notes-head">
                <div className="notes-head-text">
                    <h1 className="notes-title">{heading}</h1>
                    <p className="notes-subtitle">{subtitle}</p>
                </div>

                <div className="notes-head-actions">
                    {!isTasks && !isUpcoming && (
                        <button
                            type="button"
                            className={`icon-button ${selectionMode ? 'is-active' : ''}`}
                            aria-label={selectionMode ? 'Exit selection' : 'Select notes'}
                            aria-pressed={selectionMode}
                            title={selectionMode ? 'Exit selection' : 'Select notes'}
                            onClick={toggleSelectionMode}
                        >
                            {selectionMode ? <X size={17} /> : <ListChecks size={17} />}
                        </button>
                    )}

                    {!isTasks && !isUpcoming && (
                        <button
                            type="button"
                            className="icon-button"
                            aria-label="New note"
                            title="New note"
                            onClick={() => void createNote()}
                        >
                            <Plus size={17} />
                        </button>
                    )}

                    {view !== 'trash' && view !== 'tasks' && !isUpcoming && (
                        <Menu as="div" className="menu-root">
                            <MenuButton
                                type="button"
                                className="sort-button"
                                aria-label={`Sort notes by ${sort === 'updated' ? 'last edited' : 'title'}`}
                                title="Sort notes"
                            >
                                <ArrowUpDown size={14} />
                                <span>{sort === 'updated' ? 'Updated' : 'Title'}</span>
                            </MenuButton>
                            <MenuItems
                                anchor="bottom end"
                                portal
                                transition
                                className="menu-panel menu-panel--small"
                            >
                                <MenuItem
                                    as="button"
                                    className="menu-item"
                                    onClick={() => setSort('updated')}
                                >
                                    <Check
                                        size={14}
                                        className={sort === 'updated' ? '' : 'invisible'}
                                    />
                                    Last edited
                                </MenuItem>
                                <MenuItem
                                    as="button"
                                    className="menu-item"
                                    onClick={() => setSort('title')}
                                >
                                    <Check
                                        size={14}
                                        className={sort === 'title' ? '' : 'invisible'}
                                    />
                                    Title A–Z
                                </MenuItem>
                            </MenuItems>
                        </Menu>
                    )}
                </div>
            </header>

            {selectionMode && !isTasks && !isUpcoming && (
                <div className="bulk-bar" role="toolbar" aria-label="Bulk actions">
                    <span className="bulk-count">
                        {liveSelectedIds.length > 0
                            ? `${liveSelectedIds.length} selected`
                            : 'Select notes'}
                    </span>

                    <button
                        type="button"
                        className="bulk-link"
                        onClick={allSelected ? () => setSelectedIds([]) : selectAllVisible}
                    >
                        {allSelected ? 'Clear' : 'Select all'}
                    </button>

                    {liveSelectedIds.length > 0 && (
                        <Menu as="div" className="menu-root bulk-menu">
                            <MenuButton
                                type="button"
                                className="button button--secondary button--small bulk-action-button"
                            >
                                Actions
                            </MenuButton>
                            <MenuItems anchor="bottom end" portal transition className="menu-panel">
                                <MenuItem
                                    as="button"
                                    className="menu-item"
                                    onClick={() =>
                                        void runBulk(() =>
                                            bulkUpdate(liveSelectedIds, {
                                                isFavorite: !allFavorite
                                            })
                                        )
                                    }
                                >
                                    <Star size={14} fill={allFavorite ? 'currentColor' : 'none'} />
                                    {allFavorite ? 'Remove from favorites' : 'Add to favorites'}
                                </MenuItem>
                                <MenuItem
                                    as="button"
                                    className="menu-item"
                                    onClick={() =>
                                        void runBulk(() =>
                                            bulkUpdate(liveSelectedIds, { isPinned: !allPinned })
                                        )
                                    }
                                >
                                    <Pin size={14} fill={allPinned ? 'currentColor' : 'none'} />
                                    {allPinned ? 'Unpin notes' : 'Pin notes'}
                                </MenuItem>

                                <MenuSeparator className="menu-separator" />

                                {view === 'trash' ? (
                                    <>
                                        <MenuItem
                                            as="button"
                                            className="menu-item"
                                            onClick={() =>
                                                void runBulk(() => bulkRestore(liveSelectedIds))
                                            }
                                        >
                                            <RotateCcw size={14} />
                                            Restore notes
                                        </MenuItem>
                                        <MenuItem
                                            as="button"
                                            className="menu-item menu-item--danger"
                                            onClick={() => setConfirmBulkDelete(true)}
                                        >
                                            <Trash2 size={14} />
                                            Delete permanently
                                        </MenuItem>
                                    </>
                                ) : (
                                    <MenuItem
                                        as="button"
                                        className="menu-item menu-item--danger"
                                        onClick={() =>
                                            void runBulk(() => bulkMoveToTrash(liveSelectedIds))
                                        }
                                    >
                                        <Trash2 size={14} />
                                        Move to trash
                                    </MenuItem>
                                )}
                            </MenuItems>
                        </Menu>
                    )}
                </div>
            )}

            {error && (
                <div className="panel-error" role="alert">
                    <div>
                        <p className="panel-error-title">Couldn’t read your notes</p>
                        <p className="panel-error-body">{error}</p>
                    </div>
                    <button type="button" className="text-button" onClick={() => void refresh()}>
                        Retry
                    </button>
                </div>
            )}

            {isTasks ? (
                <TasksList />
            ) : isUpcoming ? (
                <UpcomingList />
            ) : loading && notes.length === 0 ? (
                <div className="notes-list" aria-busy="true" aria-label="Loading notes">
                    {[0, 1, 2, 3].map((row) => (
                        <div className="note-skeleton" key={row} aria-hidden="true">
                            <div className="skeleton-bar skeleton-bar--title" />
                            <div className="skeleton-bar skeleton-bar--line" />
                            <div className="skeleton-bar skeleton-bar--line skeleton-bar--short" />
                        </div>
                    ))}
                </div>
            ) : visibleNotes.length > 0 ? (
                <NotesList
                    notes={visibleNotes}
                    query={query}
                    selectionMode={selectionMode}
                    selectedIds={liveSelectedIds}
                    onToggleSelect={toggleSelected}
                />
            ) : (
                <div className="list-empty" role="status">
                    <h2>{empty.title}</h2>
                    <p>{empty.body}</p>
                    {empty.action && (
                        <button
                            type="button"
                            className="button button--secondary button--small"
                            onClick={empty.action.run}
                        >
                            {empty.action.label}
                        </button>
                    )}
                </div>
            )}

            {view === 'trash' && baseCount > 0 && (
                <footer className="notes-foot">
                    <button
                        type="button"
                        className="trash-empty"
                        onClick={() => setConfirmEmpty(true)}
                    >
                        <Trash2 size={13} />
                        Empty trash
                    </button>
                </footer>
            )}

            <ConfirmDialog
                open={confirmEmpty}
                title="Empty the trash?"
                description={`${countLabel(baseCount, 'note')} will be deleted permanently. This cannot be undone.`}
                confirmLabel="Empty trash"
                tone="danger"
                onClose={() => setConfirmEmpty(false)}
                onConfirm={async () => {
                    await emptyTrash()
                }}
            />

            <ConfirmDialog
                open={confirmBulkDelete}
                title={
                    liveSelectedIds.length === 1
                        ? 'Delete this note permanently?'
                        : `Delete ${countLabel(liveSelectedIds.length, 'note')} permanently?`
                }
                description="They will be removed from this computer. This cannot be undone."
                confirmLabel="Delete permanently"
                tone="danger"
                onClose={() => setConfirmBulkDelete(false)}
                onConfirm={async () => {
                    await runBulk(() => bulkDelete(liveSelectedIds))
                }}
            />
        </aside>
    )
}

/**
 * A search is a question, not a filing act: section labels only matter when
 * the reader opened a view, so they disappear while searching.
 */
function NotesList({
    notes,
    query,
    selectionMode,
    selectedIds,
    onToggleSelect
}: {
    notes: Note[]
    query?: string
    selectionMode: boolean
    selectedIds: string[]
    onToggleSelect: (id: string, shiftKey?: boolean) => void
}): JSX.Element {
    const { activeNote, openNote } = useWorkspace()

    const showLabels = (query?.length ?? 0) === 0
    const pinnedCount = showLabels ? notes.filter((note) => note.isPinned).length : 0
    const hasPinned = pinnedCount > 0
    const hasRest = pinnedCount < notes.length

    return (
        <div
            className="notes-list"
            role="listbox"
            aria-label="Notes"
            aria-multiselectable={selectionMode}
        >
            {hasPinned && (
                <p className="notes-section-label" role="presentation">
                    <Pin size={11} fill="currentColor" aria-hidden="true" />
                    Pinned
                </p>
            )}
            <NoteRows
                notes={hasPinned ? notes.slice(0, pinnedCount) : notes}
                activeNote={activeNote}
                onOpen={openNote}
                selectionMode={selectionMode}
                selectedIds={selectedIds}
                onToggleSelect={onToggleSelect}
            />
            {hasPinned && hasRest && (
                <>
                    <p className="notes-section-label notes-section-label--gap" role="presentation">
                        Notes
                    </p>
                    <NoteRows
                        notes={notes.slice(pinnedCount)}
                        activeNote={activeNote}
                        onOpen={openNote}
                        selectionMode={selectionMode}
                        selectedIds={selectedIds}
                        onToggleSelect={onToggleSelect}
                    />
                </>
            )}
        </div>
    )
}

function NoteRows({
    notes,
    activeNote,
    onOpen,
    selectionMode,
    selectedIds,
    onToggleSelect
}: {
    notes: Note[]
    activeNote: Note | null
    onOpen: (id: string) => void
    selectionMode: boolean
    selectedIds: string[]
    onToggleSelect: (id: string, shiftKey?: boolean) => void
}): JSX.Element {
    return (
        <>
            {notes.map((note) => (
                <NoteRow
                    key={note.id}
                    note={note}
                    isActive={activeNote?.id === note.id}
                    onOpen={() => void onOpen(note.id)}
                    selectionMode={selectionMode}
                    selected={selectedIds.includes(note.id)}
                    onToggleSelect={(shiftKey) => onToggleSelect(note.id, shiftKey)}
                />
            ))}
        </>
    )
}
