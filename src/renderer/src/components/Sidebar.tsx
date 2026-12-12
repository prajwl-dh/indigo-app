import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react'
import {
    Bookmark,
    CalendarClock,
    Columns3,
    FileText,
    ListChecks,
    MoreHorizontal,
    PanelLeftClose,
    PanelLeftOpen,
    Pencil,
    Plus,
    Search,
    Settings,
    Star,
    Trash2,
    X
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type JSX } from 'react'
import { boardCardCount, boardTitle } from '../../../shared/model/board'
import type { Note, NotesView } from '../../../shared/model/note'
import { noteMatchesSearch, parseSearch } from '../../../shared/util/noteSearch'
import { sameTag } from '../../../shared/util/tags'
import { useToast } from '../state/toast'
import { useWorkspace } from '../state/workspace'
import BoardDialog from './BoardDialog'
import ConfirmDialog from './ConfirmDialog'
import SavedSearchDialog from './SavedSearchDialog'
import TagDialog from './TagDialog'

type SidebarProps = {
    overlay: boolean
    open: boolean
    collapsed: boolean
    onToggleCollapsed: () => void
    onClose: () => void
    onOpenPalette: () => void
}

type NavItem = {
    view: NotesView
    label: string
    icon: JSX.Element
    count: number
}

function countFor(notes: Note[], predicate: (note: Note) => boolean): number {
    return notes.filter(predicate).length
}

export default function Sidebar({
    overlay,
    open,
    collapsed,
    onToggleCollapsed,
    onClose,
    onOpenPalette
}: SidebarProps): JSX.Element {
    const {
        notes,
        boards,
        activeBoard,
        tags,
        tasks,
        upcomingItems,
        view,
        activeTag,
        search,
        savedSearches,
        activeSavedSearchId,
        setView,
        setActiveTag,
        applySavedSearch,
        createSavedSearch,
        renameSavedSearch,
        deleteSavedSearch,
        closeNote,
        openBoard,
        createBoard,
        renameBoard,
        deleteBoard,
        createTag,
        renameTag,
        deleteTag,
        openSettings
    } = useWorkspace()
    const { push } = useToast()

    const [tagDialog, setTagDialog] = useState<'create' | 'rename' | null>(null)
    const [editingTag, setEditingTag] = useState('')
    const [deletingTag, setDeletingTag] = useState<string | null>(null)
    const [tagQuery, setTagQuery] = useState('')
    const tagListRef = useRef<HTMLDivElement>(null)

    const [savedDialog, setSavedDialog] = useState<'create' | 'rename' | null>(null)
    const [editingSavedSearch, setEditingSavedSearch] = useState('')
    const [deletingSavedSearch, setDeletingSavedSearch] = useState<string | null>(null)

    const [renamingBoard, setRenamingBoard] = useState<string | null>(null)
    const [deletingBoard, setDeletingBoard] = useState<string | null>(null)

    const renamingBoardTitle = useMemo(
        () => boards.find((board) => board.id === renamingBoard)?.title ?? '',
        [boards, renamingBoard]
    )
    const deletingBoardTitle = useMemo(
        () =>
            boardTitle(
                boards.find((board) => board.id === deletingBoard) ?? {
                    id: '',
                    title: '',
                    columns: [],
                    createdAt: '',
                    lastModified: ''
                }
            ),
        [boards, deletingBoard]
    )

    const navItems = useMemo<NavItem[]>(() => {
        const all = countFor(notes, (note) => !note.isInTrash)
        const favorites = countFor(notes, (note) => !note.isInTrash && note.isFavorite)
        const openTasks = tasks.filter((entry) => !entry.task.checked).length
        const dueSoon = upcomingItems.length
        const trash = countFor(notes, (note) => note.isInTrash)

        return [
            { view: 'all', label: 'All notes', icon: <FileText size={16} />, count: all },
            { view: 'favorites', label: 'Favorites', icon: <Star size={16} />, count: favorites },
            {
                view: 'tasks',
                label: 'Tasks',
                icon: <ListChecks size={16} />,
                count: openTasks
            },
            {
                view: 'upcoming',
                label: 'Upcoming',
                icon: <CalendarClock size={16} />,
                count: dueSoon
            },
            { view: 'trash', label: 'Trash', icon: <Trash2 size={16} />, count: trash }
        ]
    }, [notes, tasks, upcomingItems])

    const sortedTags = useMemo(
        () =>
            [...tags].sort((a, b) =>
                a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
            ),
        [tags]
    )

    const tagSearchVisible = sortedTags.length > 6

    const filteredTags = useMemo(() => {
        const needle = tagQuery.trim().toLowerCase()
        if (!needle) return sortedTags
        return sortedTags.filter((tag) => tag.name.toLowerCase().includes(needle))
    }, [sortedTags, tagQuery])

    // The tag list can run long, so the search field hands focus straight to the
    // first match and the arrow keys walk the list from there.
    const focusTag = (offset: number): void => {
        const buttons = Array.from(
            tagListRef.current?.querySelectorAll<HTMLButtonElement>('.tag-filter') ?? []
        )
        if (buttons.length === 0) return
        const active = document.activeElement as HTMLElement | null
        const current = buttons.findIndex((button) => button === active)
        const next =
            current === -1 ? 0 : Math.min(buttons.length - 1, Math.max(0, current + offset))
        buttons[next]?.focus()
    }

    const tagCounts = useMemo(() => {
        const counts = new Map<string, number>()
        for (const tag of tags) {
            counts.set(
                tag.name,
                countFor(
                    notes,
                    (note) => !note.isInTrash && note.tags.some((entry) => sameTag(entry, tag.name))
                )
            )
        }
        return counts
    }, [notes, tags])

    const savedSearchCounts = useMemo(() => {
        const counts = new Map<string, number>()
        for (const saved of savedSearches) {
            const parsed = parseSearch(saved.query)
            counts.set(
                saved.id,
                notes.filter((note) => !note.isInTrash && noteMatchesSearch(note, parsed)).length
            )
        }
        return counts
    }, [notes, savedSearches])

    useEffect(() => {
        if (!overlay || !open) return

        const onKeyDown = (event: KeyboardEvent): void => {
            if (event.key !== 'Escape') return
            onClose()
        }

        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
    }, [onClose, open, overlay])

    const selectView = (next: NotesView): void => {
        onClose()
        if (overlay) void closeNote()
        void setView(next)
    }

    const selectTag = (name: string): void => {
        onClose()
        void setActiveTag(name)
    }

    const selectSavedSearch = (id: string): void => {
        onClose()
        void applySavedSearch(id)
    }

    const selectBoard = (id: string): void => {
        onClose()
        void openBoard(id)
    }

    const openSavedSearchCreate = (): void => {
        if (!search.trim()) {
            push('Type a search first, then save it as a view.')
            return
        }
        setEditingSavedSearch('')
        setSavedDialog('create')
    }

    const submitTag = async (name: string): Promise<void> => {
        if (tagDialog === 'rename') {
            await renameTag(editingTag, name)
            return
        }

        const tag = await createTag(name)
        push(`Tag “${tag.name}” created.`)
    }

    return (
        <>
            <aside
                className="sidebar"
                data-overlay={overlay ? 'true' : 'false'}
                data-open={open ? 'true' : 'false'}
                data-collapsed={collapsed ? 'true' : 'false'}
                aria-label="Indigo navigation"
            >
                <div className="sidebar-head">
                    <div className="sidebar-heading">
                        <span className="sidebar-title">Indigo</span>
                    </div>
                    <button
                        type="button"
                        className="icon-button sidebar-toggle"
                        aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                        aria-expanded={!collapsed}
                        title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                        onClick={onToggleCollapsed}
                    >
                        {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
                    </button>
                </div>

                <nav className="sidebar-nav">
                    <div className="nav-group">
                        <p className="nav-group-label">Notes</p>
                        {navItems.map((item) => {
                            const selected = view === item.view && activeTag === null
                            return (
                                <button
                                    type="button"
                                    key={item.view}
                                    className="nav-item"
                                    data-active={selected ? 'true' : 'false'}
                                    aria-current={selected ? 'page' : undefined}
                                    aria-label={item.label}
                                    title={item.label}
                                    onClick={() => selectView(item.view)}
                                >
                                    <span className="nav-icon">{item.icon}</span>
                                    <span className="nav-label">{item.label}</span>
                                    <span className="nav-count">{item.count}</span>
                                </button>
                            )
                        })}
                    </div>

                    <div
                        className="nav-group nav-group--tags"
                        data-empty={sortedTags.length === 0 ? 'true' : 'false'}
                    >
                        <div className="nav-group-head">
                            <p className="nav-group-label">Tags</p>
                            <button
                                type="button"
                                className="nav-add"
                                aria-label="New tag"
                                title="New tag"
                                onClick={() => {
                                    setEditingTag('')
                                    setTagDialog('create')
                                }}
                            >
                                <Plus size={14} />
                            </button>
                        </div>

                        {tagSearchVisible && (
                            <div className="tag-search-row">
                                <Search size={12} aria-hidden="true" />
                                <input
                                    className="tag-search-input"
                                    type="search"
                                    value={tagQuery}
                                    placeholder="Find a tag"
                                    aria-label="Find a tag"
                                    spellCheck={false}
                                    onChange={(event) => setTagQuery(event.target.value)}
                                    onKeyDown={(event) => {
                                        if (event.key === 'ArrowDown') {
                                            event.preventDefault()
                                            focusTag(0)
                                        }
                                        if (event.key === 'Escape') {
                                            event.preventDefault()
                                            setTagQuery('')
                                        }
                                    }}
                                />
                                {tagQuery && (
                                    <button
                                        type="button"
                                        className="tag-search-clear"
                                        aria-label="Clear tag search"
                                        title="Clear"
                                        onClick={() => setTagQuery('')}
                                    >
                                        <X size={11} />
                                    </button>
                                )}
                            </div>
                        )}

                        {filteredTags.length > 0 ? (
                            <div className="tag-list" ref={tagListRef}>
                                {filteredTags.map((tag) => {
                                    const selected =
                                        activeTag !== null && sameTag(activeTag, tag.name)

                                    return (
                                        <div
                                            className="tag-list-row"
                                            key={tag.name}
                                            data-active={selected ? 'true' : 'false'}
                                        >
                                            <button
                                                type="button"
                                                className="tag-filter"
                                                aria-pressed={selected}
                                                aria-label={`Filter by ${tag.name}`}
                                                title={tag.name}
                                                onClick={() => selectTag(tag.name)}
                                                onKeyDown={(event) => {
                                                    if (event.key === 'ArrowDown') {
                                                        event.preventDefault()
                                                        focusTag(1)
                                                    }
                                                    if (event.key === 'ArrowUp') {
                                                        event.preventDefault()
                                                        focusTag(-1)
                                                    }
                                                }}
                                            >
                                                <span className="tag-filter-name">{tag.name}</span>
                                                <span className="tag-filter-count">
                                                    {tagCounts.get(tag.name) ?? 0}
                                                </span>
                                            </button>

                                            <Menu as="div" className="menu-root tag-menu">
                                                <MenuButton
                                                    type="button"
                                                    className="icon-button icon-button--small tag-menu-button"
                                                    aria-label={`Manage tag ${tag.name}`}
                                                    title={`Manage ${tag.name}`}
                                                >
                                                    <MoreHorizontal size={14} />
                                                </MenuButton>
                                                <MenuItems
                                                    anchor="right start"
                                                    portal
                                                    transition
                                                    className="menu-panel menu-panel--small"
                                                >
                                                    <MenuItem
                                                        as="button"
                                                        className="menu-item"
                                                        onClick={() => {
                                                            setEditingTag(tag.name)
                                                            setTagDialog('rename')
                                                        }}
                                                    >
                                                        <Pencil size={14} />
                                                        Rename tag
                                                    </MenuItem>
                                                    <MenuItem
                                                        as="button"
                                                        className="menu-item menu-item--danger"
                                                        onClick={() => setDeletingTag(tag.name)}
                                                    >
                                                        <Trash2 size={14} />
                                                        Delete tag
                                                    </MenuItem>
                                                </MenuItems>
                                            </Menu>
                                        </div>
                                    )
                                })}
                            </div>
                        ) : (
                            <p className="tag-list-empty">
                                {tagQuery ? 'No tags match that name.' : null}
                            </p>
                        )}
                    </div>

                    <div
                        className="nav-group nav-group--boards"
                        data-empty={boards.length === 0 ? 'true' : 'false'}
                    >
                        <div className="nav-group-head">
                            <p className="nav-group-label">Boards</p>
                            <button
                                type="button"
                                className="nav-add"
                                aria-label="New board"
                                title="New board"
                                onClick={() => void createBoard()}
                            >
                                <Plus size={14} />
                            </button>
                        </div>

                        {boards.length > 0 && (
                            <div className="board-list">
                                {boards.map((board) => {
                                    const selected = activeBoard?.id === board.id
                                    const cards = boardCardCount(board)
                                    return (
                                        <div
                                            className="board-row"
                                            key={board.id}
                                            data-active={selected ? 'true' : 'false'}
                                        >
                                            <button
                                                type="button"
                                                className="nav-item board-item"
                                                data-active={selected ? 'true' : 'false'}
                                                aria-current={selected ? 'page' : undefined}
                                                aria-label={`Board ${boardTitle(board)}`}
                                                title={boardTitle(board)}
                                                onClick={() => selectBoard(board.id)}
                                            >
                                                <span className="nav-icon">
                                                    <Columns3 size={15} />
                                                </span>
                                                <span className="nav-label">
                                                    {boardTitle(board)}
                                                </span>
                                                <span className="nav-count">{cards}</span>
                                            </button>

                                            <Menu as="div" className="menu-root board-menu">
                                                <MenuButton
                                                    type="button"
                                                    className="icon-button icon-button--small board-menu-button"
                                                    aria-label={`Manage board ${boardTitle(board)}`}
                                                    title={`Manage ${boardTitle(board)}`}
                                                >
                                                    <MoreHorizontal size={14} />
                                                </MenuButton>
                                                <MenuItems
                                                    anchor="right start"
                                                    portal
                                                    transition
                                                    className="menu-panel menu-panel--small"
                                                >
                                                    <MenuItem
                                                        as="button"
                                                        className="menu-item"
                                                        onClick={() => setRenamingBoard(board.id)}
                                                    >
                                                        <Pencil size={14} />
                                                        Rename board
                                                    </MenuItem>
                                                    <MenuItem
                                                        as="button"
                                                        className="menu-item menu-item--danger"
                                                        onClick={() => setDeletingBoard(board.id)}
                                                    >
                                                        <Trash2 size={14} />
                                                        Delete board
                                                    </MenuItem>
                                                </MenuItems>
                                            </Menu>
                                        </div>
                                    )
                                })}
                            </div>
                        )}
                    </div>

                    <div
                        className="nav-group nav-group--saved"
                        data-empty={savedSearches.length === 0 ? 'true' : 'false'}
                    >
                        <div className="nav-group-head">
                            <p className="nav-group-label">Saved searches</p>
                            <button
                                type="button"
                                className="nav-add"
                                aria-label="Save this search"
                                title={
                                    search.trim()
                                        ? 'Save this search as a view'
                                        : 'Type a search first, then save it'
                                }
                                disabled={!search.trim()}
                                onClick={openSavedSearchCreate}
                            >
                                <Plus size={14} />
                            </button>
                        </div>

                        {savedSearches.length > 0 ? (
                            <div className="saved-search-list">
                                {savedSearches.map((saved) => {
                                    const selected = activeSavedSearchId === saved.id
                                    return (
                                        <div
                                            className="saved-search-row"
                                            key={saved.id}
                                            data-active={selected ? 'true' : 'false'}
                                        >
                                            <button
                                                type="button"
                                                className="nav-item saved-search-item"
                                                data-active={selected ? 'true' : 'false'}
                                                aria-current={selected ? 'page' : undefined}
                                                aria-label={`Saved search ${saved.name}`}
                                                title={`${saved.name} — ${saved.query}`}
                                                onClick={() => selectSavedSearch(saved.id)}
                                            >
                                                <span className="nav-icon">
                                                    <Bookmark size={15} />
                                                </span>
                                                <span className="nav-label">{saved.name}</span>
                                                <span className="nav-count">
                                                    {savedSearchCounts.get(saved.id) ?? 0}
                                                </span>
                                            </button>

                                            <Menu as="div" className="menu-root saved-search-menu">
                                                <MenuButton
                                                    type="button"
                                                    className="icon-button icon-button--small saved-search-menu-button"
                                                    aria-label={`Manage saved search ${saved.name}`}
                                                    title={`Manage ${saved.name}`}
                                                >
                                                    <MoreHorizontal size={14} />
                                                </MenuButton>
                                                <MenuItems
                                                    anchor="right start"
                                                    portal
                                                    transition
                                                    className="menu-panel menu-panel--small"
                                                >
                                                    <MenuItem
                                                        as="button"
                                                        className="menu-item"
                                                        onClick={() => {
                                                            setEditingSavedSearch(saved.id)
                                                            setSavedDialog('rename')
                                                        }}
                                                    >
                                                        <Pencil size={14} />
                                                        Rename search
                                                    </MenuItem>
                                                    <MenuItem
                                                        as="button"
                                                        className="menu-item menu-item--danger"
                                                        onClick={() =>
                                                            setDeletingSavedSearch(saved.id)
                                                        }
                                                    >
                                                        <Trash2 size={14} />
                                                        Delete search
                                                    </MenuItem>
                                                </MenuItems>
                                            </Menu>
                                        </div>
                                    )
                                })}
                            </div>
                        ) : (
                            <p className="saved-search-empty">
                                Search for something, then save it here.
                            </p>
                        )}
                    </div>
                </nav>

                <footer className="sidebar-foot">
                    <button
                        type="button"
                        className="nav-item nav-item--quiet"
                        aria-label="Quick switcher"
                        title="Quick switcher"
                        onClick={() => {
                            onClose()
                            onOpenPalette()
                        }}
                    >
                        <span className="nav-icon">
                            <Search size={16} />
                        </span>
                        <span className="nav-label">Quick switcher</span>
                        <kbd className="nav-key">⌘P</kbd>
                    </button>

                    <button
                        type="button"
                        className="nav-item nav-item--quiet"
                        aria-haspopup="dialog"
                        aria-label="Settings"
                        title="Settings"
                        onClick={() => {
                            onClose()
                            openSettings()
                        }}
                    >
                        <span className="nav-icon">
                            <Settings size={16} />
                        </span>
                        <span className="nav-label">Settings</span>
                    </button>
                </footer>
            </aside>

            <TagDialog
                key={tagDialog === null ? 'closed' : `${tagDialog}:${editingTag}`}
                open={tagDialog !== null}
                mode={tagDialog === 'rename' ? 'rename' : 'create'}
                initialName={editingTag}
                onClose={() => {
                    setTagDialog(null)
                    setEditingTag('')
                }}
                onSubmit={submitTag}
            />

            <SavedSearchDialog
                key={
                    savedDialog === null
                        ? 'closed'
                        : `${savedDialog}:${editingSavedSearch}:${search}`
                }
                open={savedDialog !== null}
                mode={savedDialog === 'rename' ? 'rename' : 'create'}
                initialName={
                    savedDialog === 'rename'
                        ? (savedSearches.find((entry) => entry.id === editingSavedSearch)?.name ??
                          '')
                        : ''
                }
                query={
                    savedDialog === 'rename'
                        ? (savedSearches.find((entry) => entry.id === editingSavedSearch)?.query ??
                          search)
                        : search
                }
                onClose={() => {
                    setSavedDialog(null)
                    setEditingSavedSearch('')
                }}
                onSubmit={async (name) => {
                    if (savedDialog === 'rename') {
                        await renameSavedSearch(editingSavedSearch, name)
                        return
                    }
                    await createSavedSearch(name)
                }}
            />

            <ConfirmDialog
                open={deletingSavedSearch !== null}
                title="Delete this saved search?"
                description="The view leaves the sidebar. Your notes and the search itself are untouched."
                confirmLabel="Delete search"
                tone="danger"
                onClose={() => setDeletingSavedSearch(null)}
                onConfirm={async () => {
                    if (!deletingSavedSearch) return
                    await deleteSavedSearch(deletingSavedSearch)
                }}
            />

            <ConfirmDialog
                open={deletingTag !== null}
                title={deletingTag ? `Delete the tag “${deletingTag}”?` : 'Delete this tag?'}
                description="The tag will be removed from every note. The notes themselves stay in your library."
                confirmLabel="Delete tag"
                tone="danger"
                onClose={() => setDeletingTag(null)}
                onConfirm={async () => {
                    if (!deletingTag) return
                    await deleteTag(deletingTag)
                }}
            />

            <BoardDialog
                key={renamingBoard ?? 'closed'}
                open={renamingBoard !== null}
                initialTitle={renamingBoardTitle}
                onClose={() => setRenamingBoard(null)}
                onSubmit={async (title) => {
                    if (!renamingBoard) return
                    await renameBoard(renamingBoard, title)
                }}
            />

            <ConfirmDialog
                open={deletingBoard !== null}
                title={
                    deletingBoard
                        ? `Delete the board “${deletingBoardTitle}”?`
                        : 'Delete this board?'
                }
                description="The board and its cards are removed. Notes that link to it stay in your library."
                confirmLabel="Delete board"
                tone="danger"
                onClose={() => setDeletingBoard(null)}
                onConfirm={async () => {
                    if (!deletingBoard) return
                    await deleteBoard(deletingBoard)
                }}
            />
        </>
    )
}
