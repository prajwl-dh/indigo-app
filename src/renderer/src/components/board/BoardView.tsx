import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react'
import {
    ArrowLeft,
    CalendarClock,
    ChevronLeft,
    ChevronRight,
    Columns3,
    FileText,
    Link2,
    MoreHorizontal,
    Pencil,
    Plus,
    SquareKanban,
    Trash2
} from 'lucide-react'
import {
    useEffect,
    useMemo,
    useRef,
    useState,
    type DragEvent,
    type JSX,
    type KeyboardEvent
} from 'react'
import { createPortal } from 'react-dom'
import type { Board, BoardCard, BoardColumn } from '../../../../shared/model/board'
import { MAX_BOARD_COLUMNS, boardCardCount, findCard } from '../../../../shared/model/board'
import { dueBucket, dueLabel } from '../../../../shared/util/schedule'
import { edgeScrollSpeed } from '../../lib/edgeScroll'
import { noteTitle } from '../../lib/format'
import { useToast } from '../../state/toast'
import { useWorkspace } from '../../state/workspace'
import CardDialog from './CardDialog'
import ConfirmDialog from '../ConfirmDialog'
import { useTitleBarSlots } from '../titleBarSlotContext'

type BoardViewProps = {
    board: Board
    isCompact: boolean
}

type DragState = { cardId: string; fromColumnId: string }
type DropTarget = { columnId: string; index: number }
type CardPicker = 'note' | 'card' | null

export default function BoardView({ board, isCompact }: BoardViewProps): JSX.Element {
    const {
        notes,
        backlinksForBoard,
        closeBoard,
        renameBoard,
        deleteBoard,
        addColumn,
        renameColumn,
        deleteColumn,
        moveColumn,
        addCard,
        updateCard,
        deleteCard,
        moveCard,
        openNote,
        scheduledForCard,
        cardReveal,
        clearCardReveal
    } = useWorkspace()
    const { actions: actionsSlot, back: backSlot } = useTitleBarSlots()
    const { pushError } = useToast()

    const [titleDraft, setTitleDraft] = useState(board.title)
    const [columnDrafts, setColumnDrafts] = useState<Record<string, string>>({})
    const [newCardColumnId, setNewCardColumnId] = useState<string | null>(null)
    const [openCardId, setOpenCardId] = useState<string | null>(null)
    const [cardPicker, setCardPicker] = useState<CardPicker>(null)
    const [dragging, setDragging] = useState<DragState | null>(null)
    const [dropTarget, setDropTarget] = useState<DropTarget | null>(null)
    const [confirmColumn, setConfirmColumn] = useState<string | null>(null)
    const [addingColumn, setAddingColumn] = useState(false)
    const [columnDraft, setColumnDraft] = useState('')
    const [revealedCardId, setRevealedCardId] = useState<string | null>(null)

    const boardScrollRef = useRef<HTMLDivElement>(null)
    const boardColumnsRef = useRef<HTMLDivElement>(null)
    const autoScrollRef = useRef({ x: 0, y: 0, frame: 0 })
    const revealTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

    useEffect(() => {
        // The board can be renamed from the sidebar while it is open.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setTitleDraft(board.title)
    }, [board.id, board.title])

    useEffect(() => {
        const autoScroll = autoScrollRef.current
        return () => {
            if (revealTimer.current) clearTimeout(revealTimer.current)
            if (autoScroll.frame) cancelAnimationFrame(autoScroll.frame)
        }
    }, [])

    // The Upcoming agenda points at a card by asking the board for it. The
    // board answers by scrolling that card into view and flashing it, the
    // same way a task link reveals its block in a note.
    useEffect(() => {
        if (!cardReveal || cardReveal.boardId !== board.id) return
        const target = findCard(board, cardReveal.cardId)
        clearCardReveal(cardReveal.nonce)
        if (!target) return

        const element = document.querySelector<HTMLElement>(
            `[data-card-id="${CSS.escape(target.card.id)}"]`
        )
        element?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })

        // eslint-disable-next-line react-hooks/set-state-in-effect
        setRevealedCardId(target.card.id)
        if (revealTimer.current) clearTimeout(revealTimer.current)
        revealTimer.current = setTimeout(() => setRevealedCardId(null), 1800)
    }, [board, cardReveal, clearCardReveal])

    const notesById = useMemo(() => new Map(notes.map((note) => [note.id, note])), [notes])
    const backlinks = useMemo(() => backlinksForBoard(board.id), [backlinksForBoard, board.id])
    const cardCount = boardCardCount(board)
    const atColumnLimit = board.columns.length >= MAX_BOARD_COLUMNS
    const openSheet = useMemo(
        () => (openCardId ? findCard(board, openCardId) : null),
        [board, openCardId]
    )
    const newCardColumn = useMemo(
        () =>
            newCardColumnId
                ? (board.columns.find((column) => column.id === newCardColumnId) ?? null)
                : null,
        [board.columns, newCardColumnId]
    )

    const focusBoardTitle = (): void => {
        const input = document.querySelector<HTMLInputElement>('.board-title-input')
        input?.focus()
        input?.select()
    }

    const focusColumnTitle = (columnId: string): void => {
        const input = document.querySelector<HTMLInputElement>(
            `[data-column-title="${CSS.escape(columnId)}"]`
        )
        input?.focus()
        input?.select()
    }

    const openCardSheet = (cardId: string, picker: CardPicker = null): void => {
        if (!findCard(board, cardId)) return
        setNewCardColumnId(null)
        setCardPicker(picker)
        setOpenCardId(cardId)
    }

    const openNewCard = (columnId: string): void => {
        setOpenCardId(null)
        setCardPicker(null)
        setNewCardColumnId(columnId)
    }

    const clearColumnDraft = (columnId: string): void => {
        setColumnDrafts((current) => {
            if (!(columnId in current)) return current
            const next = { ...current }
            delete next[columnId]
            return next
        })
    }

    const commitTitle = (): void => {
        const next = titleDraft.trim()
        if (!next || next === board.title) {
            setTitleDraft(board.title)
            return
        }
        void renameBoard(board.id, next).catch((caught) =>
            pushError(caught, 'Could not rename that board.')
        )
    }

    const commitColumnTitle = (column: BoardColumn): void => {
        const next = (columnDrafts[column.id] ?? column.title).trim()
        if (!next || next === column.title) {
            clearColumnDraft(column.id)
            return
        }
        void renameColumn(board.id, column.id, next)
            .then(() => clearColumnDraft(column.id))
            .catch((caught) => pushError(caught, 'Could not rename that column.'))
    }

    const submitColumn = async (): Promise<void> => {
        const title = columnDraft.trim()
        if (!title) {
            setAddingColumn(false)
            return
        }
        try {
            await addColumn(board.id, title)
            setColumnDraft('')
            setAddingColumn(false)
        } catch (caught) {
            pushError(caught, 'Could not add that column.')
        }
    }

    /**
     * Drag near an edge and the board keeps scrolling that way, the way a
     * ticket board does. The loop only runs while a card is being dragged.
     */
    const stepAutoScroll = (): void => {
        const state = autoScrollRef.current
        if (boardColumnsRef.current && state.x !== 0) {
            boardColumnsRef.current.scrollLeft += state.x
        }
        if (boardScrollRef.current && state.y !== 0) {
            boardScrollRef.current.scrollTop += state.y
        }
        state.frame = requestAnimationFrame(stepAutoScroll)
    }

    const trackAutoScroll = (clientX: number, clientY: number): void => {
        const columns = boardColumnsRef.current
        const scroller = boardScrollRef.current
        if (!columns || !scroller) return

        const columnsRect = columns.getBoundingClientRect()
        const scrollRect = scroller.getBoundingClientRect()
        autoScrollRef.current.x = edgeScrollSpeed(clientX, columnsRect.left, columnsRect.right)
        autoScrollRef.current.y = edgeScrollSpeed(clientY, scrollRect.top, scrollRect.bottom)
    }

    const startDrag = (event: DragEvent<HTMLElement>, card: BoardCard, columnId: string): void => {
        event.dataTransfer.effectAllowed = 'move'
        event.dataTransfer.setData('text/plain', card.id)
        setDragging({ cardId: card.id, fromColumnId: columnId })

        autoScrollRef.current.x = 0
        autoScrollRef.current.y = 0
        if (!autoScrollRef.current.frame) {
            autoScrollRef.current.frame = requestAnimationFrame(stepAutoScroll)
        }
    }

    const endDrag = (): void => {
        setDragging(null)
        setDropTarget(null)
        const state = autoScrollRef.current
        if (state.frame) cancelAnimationFrame(state.frame)
        state.frame = 0
        state.x = 0
        state.y = 0
    }

    const dragOverColumn = (event: DragEvent<HTMLDivElement>, column: BoardColumn): void => {
        if (!dragging) return
        event.preventDefault()
        event.dataTransfer.dropEffect = 'move'
        trackAutoScroll(event.clientX, event.clientY)
        setDropTarget({ columnId: column.id, index: column.cards.length })
    }

    const dragOverCard = (
        event: DragEvent<HTMLElement>,
        column: BoardColumn,
        index: number
    ): void => {
        if (!dragging) return
        event.preventDefault()
        event.stopPropagation()
        event.dataTransfer.dropEffect = 'move'
        trackAutoScroll(event.clientX, event.clientY)
        setDropTarget({ columnId: column.id, index })
    }

    const dropOnColumn = (event: DragEvent<HTMLDivElement>, columnId: string): void => {
        event.preventDefault()
        if (dragging && dropTarget?.columnId === columnId) {
            void moveCard({
                boardId: board.id,
                cardId: dragging.cardId,
                toColumnId: columnId,
                toIndex: dropTarget.index
            }).catch((caught) => pushError(caught, 'Could not move that card.'))
        }
        endDrag()
    }

    const boardActions = (
        <div className="board-actions">
            <Menu as="div" className="menu-root">
                <MenuButton
                    type="button"
                    className="icon-button"
                    aria-label="Board options"
                    title="Board options"
                >
                    <MoreHorizontal size={16} />
                </MenuButton>
                <MenuItems anchor="bottom end" portal transition className="menu-panel">
                    <MenuItem as="button" className="menu-item" onClick={focusBoardTitle}>
                        <Pencil size={14} />
                        Rename board
                    </MenuItem>
                    <MenuItem
                        as="button"
                        className="menu-item menu-item--danger"
                        onClick={() => {
                            void deleteBoard(board.id).catch((caught) =>
                                pushError(caught, 'Could not delete that board.')
                            )
                        }}
                    >
                        <Trash2 size={14} />
                        Delete board
                    </MenuItem>
                </MenuItems>
            </Menu>
        </div>
    )

    return (
        <section className="board-pane" aria-label="Board">
            {actionsSlot && createPortal(boardActions, actionsSlot)}
            {isCompact &&
                backSlot &&
                createPortal(
                    <button
                        type="button"
                        className="icon-button"
                        aria-label="Back to notes"
                        title="Back to notes"
                        onClick={closeBoard}
                    >
                        <ArrowLeft size={17} />
                    </button>,
                    backSlot
                )}

            <div className="board-scroll" ref={boardScrollRef}>
                <div className="board-page">
                    <header className="board-head">
                        <div className="board-heading">
                            <input
                                className="board-title-input"
                                value={titleDraft}
                                maxLength={120}
                                aria-label="Board title"
                                spellCheck={false}
                                onChange={(event) => setTitleDraft(event.target.value)}
                                onBlur={commitTitle}
                                onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
                                    if (event.key === 'Enter') {
                                        event.preventDefault()
                                        event.currentTarget.blur()
                                    }
                                    if (event.key === 'Escape') {
                                        setTitleDraft(board.title)
                                        event.currentTarget.blur()
                                    }
                                }}
                            />
                            <p className="board-subtitle">
                                {cardCount} {cardCount === 1 ? 'card' : 'cards'}
                                <span className="board-subtitle-sep" aria-hidden="true">
                                    ·
                                </span>
                                {board.columns.length}{' '}
                                {board.columns.length === 1 ? 'column' : 'columns'}
                            </p>
                        </div>

                        <div className="board-head-actions">
                            <button
                                type="button"
                                className="board-add-column-head"
                                title={
                                    atColumnLimit ? 'A board can hold 12 columns.' : 'Add a column'
                                }
                                disabled={atColumnLimit}
                                onClick={() => setAddingColumn(true)}
                            >
                                <Plus size={14} aria-hidden="true" />
                                Add column
                            </button>
                        </div>
                    </header>

                    <div className="board-canvas">
                        <div
                            className="board-columns"
                            ref={boardColumnsRef}
                            onDragOver={(event) => {
                                if (!dragging) return
                                trackAutoScroll(event.clientX, event.clientY)
                            }}
                        >
                            {board.columns.map((column, columnIndex) => (
                                <section
                                    className="board-column"
                                    key={column.id}
                                    data-column-id={column.id}
                                    data-drop={
                                        dropTarget?.columnId === column.id ? 'true' : 'false'
                                    }
                                    aria-label={`${column.title} column`}
                                >
                                    <header className="board-column-head">
                                        <input
                                            className="board-column-title"
                                            value={columnDrafts[column.id] ?? column.title}
                                            maxLength={80}
                                            aria-label={`Column ${column.title} title`}
                                            data-column-title={column.id}
                                            spellCheck={false}
                                            onChange={(event) =>
                                                setColumnDrafts((current) => ({
                                                    ...current,
                                                    [column.id]: event.target.value
                                                }))
                                            }
                                            onBlur={() => commitColumnTitle(column)}
                                            onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
                                                if (event.key === 'Enter') {
                                                    event.preventDefault()
                                                    event.currentTarget.blur()
                                                }
                                                if (event.key === 'Escape') {
                                                    clearColumnDraft(column.id)
                                                    event.currentTarget.blur()
                                                }
                                            }}
                                        />
                                        <span
                                            className="board-column-count"
                                            aria-label={`${column.cards.length} ${
                                                column.cards.length === 1 ? 'card' : 'cards'
                                            }`}
                                        >
                                            {column.cards.length}
                                        </span>
                                        <Menu as="div" className="menu-root board-column-menu">
                                            <MenuButton
                                                type="button"
                                                className="icon-button icon-button--small"
                                                aria-label={`Manage column ${column.title}`}
                                                title={`Manage ${column.title}`}
                                            >
                                                <MoreHorizontal size={14} />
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
                                                    onClick={() => focusColumnTitle(column.id)}
                                                >
                                                    <Pencil size={14} />
                                                    Rename column
                                                </MenuItem>
                                                <MenuItem
                                                    as="button"
                                                    className="menu-item"
                                                    disabled={columnIndex === 0}
                                                    onClick={() =>
                                                        void moveColumn(
                                                            board.id,
                                                            column.id,
                                                            columnIndex - 1
                                                        ).catch((caught) =>
                                                            pushError(
                                                                caught,
                                                                'Could not move that column.'
                                                            )
                                                        )
                                                    }
                                                >
                                                    <ChevronLeft size={14} />
                                                    Move left
                                                </MenuItem>
                                                <MenuItem
                                                    as="button"
                                                    className="menu-item"
                                                    disabled={
                                                        columnIndex === board.columns.length - 1
                                                    }
                                                    onClick={() =>
                                                        void moveColumn(
                                                            board.id,
                                                            column.id,
                                                            columnIndex + 1
                                                        ).catch((caught) =>
                                                            pushError(
                                                                caught,
                                                                'Could not move that column.'
                                                            )
                                                        )
                                                    }
                                                >
                                                    <ChevronRight size={14} />
                                                    Move right
                                                </MenuItem>
                                                <MenuItem
                                                    as="button"
                                                    className="menu-item menu-item--danger"
                                                    onClick={() => setConfirmColumn(column.id)}
                                                >
                                                    <Trash2 size={14} />
                                                    Delete column
                                                </MenuItem>
                                            </MenuItems>
                                        </Menu>
                                    </header>

                                    <div
                                        className="board-column-cards"
                                        onDragOver={(event) => dragOverColumn(event, column)}
                                        onDrop={(event) => dropOnColumn(event, column.id)}
                                    >
                                        {column.cards.map((card, index) => {
                                            const isDragging = dragging?.cardId === card.id
                                            const visibleLinks = card.links.slice(0, 3)
                                            const hiddenLinks =
                                                card.links.length - visibleLinks.length
                                            const scheduled = scheduledForCard(board.id, card.id)

                                            return (
                                                <article
                                                    className="board-card"
                                                    key={card.id}
                                                    draggable
                                                    data-card-id={card.id}
                                                    data-reveal={
                                                        revealedCardId === card.id
                                                            ? 'true'
                                                            : 'false'
                                                    }
                                                    data-dragging={isDragging ? 'true' : 'false'}
                                                    data-drop-before={
                                                        dropTarget?.columnId === column.id &&
                                                        dropTarget.index === index
                                                            ? 'true'
                                                            : 'false'
                                                    }
                                                    onDragStart={(event) =>
                                                        startDrag(event, card, column.id)
                                                    }
                                                    onDragEnd={endDrag}
                                                    onDragOver={(event) =>
                                                        dragOverCard(event, column, index)
                                                    }
                                                >
                                                    <button
                                                        type="button"
                                                        className="board-card-body"
                                                        aria-label={`Open card ${card.title}`}
                                                        onClick={() => openCardSheet(card.id)}
                                                    >
                                                        <span className="board-card-title">
                                                            {card.title || 'Untitled card'}
                                                        </span>
                                                        {card.description && (
                                                            <span className="board-card-description">
                                                                {card.description}
                                                            </span>
                                                        )}
                                                    </button>

                                                    {scheduled && (
                                                        <span
                                                            className={`board-card-due board-card-due--${dueBucket(
                                                                scheduled.dueDate
                                                            )}`}
                                                            data-done={
                                                                scheduled.done ? 'true' : 'false'
                                                            }
                                                            title={`Due ${dueLabel(
                                                                scheduled.dueDate,
                                                                scheduled.time
                                                            )}`}
                                                        >
                                                            <CalendarClock
                                                                size={11}
                                                                aria-hidden="true"
                                                            />
                                                            {dueLabel(
                                                                scheduled.dueDate,
                                                                scheduled.time
                                                            )}
                                                        </span>
                                                    )}

                                                    {card.links.length > 0 && (
                                                        <div className="board-card-links">
                                                            {visibleLinks.map((link) => {
                                                                if (link.kind === 'note') {
                                                                    const note = notesById.get(
                                                                        link.noteId
                                                                    )
                                                                    const label = note
                                                                        ? noteTitle(note)
                                                                        : 'Note removed'
                                                                    return (
                                                                        <button
                                                                            type="button"
                                                                            className="board-card-chip"
                                                                            key={`note-${link.noteId}`}
                                                                            disabled={!note}
                                                                            title={
                                                                                note
                                                                                    ? `Open ${label}`
                                                                                    : 'The linked note was removed'
                                                                            }
                                                                            onClick={() =>
                                                                                note &&
                                                                                void openNote(
                                                                                    note.id
                                                                                )
                                                                            }
                                                                        >
                                                                            <FileText
                                                                                size={11}
                                                                                aria-hidden="true"
                                                                            />
                                                                            <span>{label}</span>
                                                                        </button>
                                                                    )
                                                                }

                                                                const target = findCard(
                                                                    board,
                                                                    link.cardId
                                                                )
                                                                return (
                                                                    <button
                                                                        type="button"
                                                                        className="board-card-chip"
                                                                        key={`card-${link.cardId}`}
                                                                        disabled={!target}
                                                                        title={
                                                                            target
                                                                                ? `Open ${target.card.title}`
                                                                                : 'The linked card was removed'
                                                                        }
                                                                        onClick={() =>
                                                                            target &&
                                                                            openCardSheet(
                                                                                target.card.id
                                                                            )
                                                                        }
                                                                    >
                                                                        <SquareKanban
                                                                            size={11}
                                                                            aria-hidden="true"
                                                                        />
                                                                        <span>
                                                                            {target
                                                                                ? target.card.title
                                                                                : 'Card removed'}
                                                                        </span>
                                                                    </button>
                                                                )
                                                            })}
                                                            {hiddenLinks > 0 && (
                                                                <button
                                                                    type="button"
                                                                    className="board-card-chip board-card-chip--more"
                                                                    title={`${hiddenLinks} more ${
                                                                        hiddenLinks === 1
                                                                            ? 'link'
                                                                            : 'links'
                                                                    }`}
                                                                    onClick={() =>
                                                                        openCardSheet(card.id)
                                                                    }
                                                                >
                                                                    +{hiddenLinks}
                                                                </button>
                                                            )}
                                                        </div>
                                                    )}

                                                    <Menu
                                                        as="div"
                                                        className="menu-root board-card-menu"
                                                    >
                                                        <MenuButton
                                                            type="button"
                                                            className="icon-button icon-button--small board-card-menu-button"
                                                            aria-label={`Card options: ${
                                                                card.title || 'Untitled card'
                                                            }`}
                                                            title="Card options"
                                                        >
                                                            <MoreHorizontal size={14} />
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
                                                                onClick={() =>
                                                                    openCardSheet(card.id)
                                                                }
                                                            >
                                                                <Pencil size={14} />
                                                                Edit card
                                                            </MenuItem>
                                                            <MenuItem
                                                                as="button"
                                                                className="menu-item"
                                                                onClick={() =>
                                                                    openCardSheet(card.id, 'note')
                                                                }
                                                            >
                                                                <Link2 size={14} />
                                                                Link a note
                                                            </MenuItem>
                                                            <MenuItem
                                                                as="button"
                                                                className="menu-item"
                                                                onClick={() =>
                                                                    openCardSheet(card.id, 'card')
                                                                }
                                                            >
                                                                <SquareKanban size={14} />
                                                                Link a card
                                                            </MenuItem>
                                                            <MenuItem
                                                                as="button"
                                                                className="menu-item menu-item--danger"
                                                                onClick={() => {
                                                                    void deleteCard(
                                                                        board.id,
                                                                        column.id,
                                                                        card.id
                                                                    ).catch((caught) =>
                                                                        pushError(
                                                                            caught,
                                                                            'Could not delete that card.'
                                                                        )
                                                                    )
                                                                }}
                                                            >
                                                                <Trash2 size={14} />
                                                                Delete card
                                                            </MenuItem>
                                                        </MenuItems>
                                                    </Menu>
                                                </article>
                                            )
                                        })}

                                        {dropTarget?.columnId === column.id &&
                                            dropTarget.index >= column.cards.length && (
                                                <div
                                                    className="board-drop-line"
                                                    aria-hidden="true"
                                                />
                                            )}

                                        {column.cards.length === 0 ? (
                                            <div className="board-column-empty">
                                                <p className="board-column-empty-title">
                                                    No cards yet
                                                </p>
                                                <button
                                                    type="button"
                                                    className="board-add-card board-add-card--empty"
                                                    onClick={() => openNewCard(column.id)}
                                                >
                                                    <Plus size={13} aria-hidden="true" />
                                                    Add a card
                                                </button>
                                            </div>
                                        ) : (
                                            <button
                                                type="button"
                                                className="board-add-card"
                                                onClick={() => openNewCard(column.id)}
                                            >
                                                <Plus size={13} aria-hidden="true" />
                                                Add a card
                                            </button>
                                        )}
                                    </div>
                                </section>
                            ))}

                            {board.columns.length === 0 && !addingColumn && (
                                <div className="board-empty">
                                    <Columns3 size={22} aria-hidden="true" />
                                    <p className="board-empty-title">No columns yet</p>
                                    <p className="board-empty-copy">
                                        Add a column to start arranging cards.
                                    </p>
                                </div>
                            )}

                            {addingColumn && (
                                <div className="board-column board-column--new">
                                    <p className="board-column-new-label">New column</p>
                                    <input
                                        className="board-column-input"
                                        value={columnDraft}
                                        maxLength={80}
                                        placeholder="Column name"
                                        aria-label="New column name"
                                        autoFocus
                                        onChange={(event) => setColumnDraft(event.target.value)}
                                        onKeyDown={(event) => {
                                            if (event.key === 'Enter') {
                                                event.preventDefault()
                                                void submitColumn()
                                            }
                                            if (event.key === 'Escape') {
                                                setColumnDraft('')
                                                setAddingColumn(false)
                                            }
                                        }}
                                    />
                                    <div className="board-composer-actions">
                                        <button
                                            type="button"
                                            className="button button--primary button--small"
                                            onClick={() => void submitColumn()}
                                        >
                                            Add column
                                        </button>
                                        <button
                                            type="button"
                                            className="button button--secondary button--small"
                                            onClick={() => {
                                                setColumnDraft('')
                                                setAddingColumn(false)
                                            }}
                                        >
                                            Cancel
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>

                    {backlinks.length > 0 && (
                        <footer className="board-linked">
                            <p className="board-linked-label">Linked from</p>
                            <div className="board-linked-list">
                                {backlinks.map((note) => (
                                    <button
                                        type="button"
                                        className="board-linked-note"
                                        key={note.id}
                                        onClick={() => void openNote(note.id)}
                                    >
                                        <FileText size={13} aria-hidden="true" />
                                        <span>{noteTitle(note)}</span>
                                    </button>
                                ))}
                            </div>
                        </footer>
                    )}
                </div>
            </div>

            {newCardColumn && !openSheet && (
                <CardDialog
                    key={`new-${newCardColumn.id}`}
                    board={board}
                    card={{ id: 'new', title: '', description: '', links: [], createdAt: '' }}
                    columnTitle={newCardColumn.title}
                    mode="create"
                    startPicker={null}
                    onClose={() => setNewCardColumnId(null)}
                    onCreate={async (draft) => {
                        try {
                            await addCard(board.id, newCardColumn.id, draft)
                        } catch (caught) {
                            pushError(caught, 'Could not add that card.')
                        }
                    }}
                    onOpenCard={(cardId) => {
                        setNewCardColumnId(null)
                        openCardSheet(cardId)
                    }}
                />
            )}

            {openSheet && (
                <CardDialog
                    key={openSheet.card.id}
                    board={board}
                    card={openSheet.card}
                    columnTitle={openSheet.column.title}
                    startPicker={cardPicker}
                    onClose={() => {
                        setOpenCardId(null)
                        setCardPicker(null)
                    }}
                    onSave={(patch) =>
                        updateCard(board.id, openSheet.column.id, openSheet.card.id, patch)
                    }
                    onDelete={() => {
                        void deleteCard(board.id, openSheet.column.id, openSheet.card.id).catch(
                            (caught) => pushError(caught, 'Could not delete that card.')
                        )
                    }}
                    onOpenCard={(cardId) => {
                        const target = findCard(board, cardId)
                        if (!target) return
                        setCardPicker(null)
                        setOpenCardId(target.card.id)
                    }}
                />
            )}

            <ConfirmDialog
                open={confirmColumn !== null}
                title="Delete this column?"
                description="The column and its cards are removed from this board."
                confirmLabel="Delete column"
                tone="danger"
                onClose={() => setConfirmColumn(null)}
                onConfirm={async () => {
                    if (!confirmColumn) return
                    await deleteColumn(board.id, confirmColumn)
                }}
            />
        </section>
    )
}
