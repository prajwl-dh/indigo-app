import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react'
import { CalendarClock, FileText, Link2, Plus, SquareKanban, Trash2, X } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState, type JSX } from 'react'
import type { Board, BoardCard, BoardCardLink } from '../../../../shared/model/board'
import {
    MAX_CARD_DESCRIPTION_LENGTH,
    MAX_CARD_LINKS,
    MAX_CARD_TITLE_LENGTH,
    findCard
} from '../../../../shared/model/board'
import type { ScheduleTarget } from '../../../../shared/model/schedule'
import { dueLabel } from '../../../../shared/util/schedule'
import { noteTitle } from '../../lib/format'
import { useWorkspace } from '../../state/workspace'
import ScheduleDialog from '../ScheduleDialog'
import NoteLinkDialog from '../editor/NoteLinkDialog'
import CardLinkDialog from './CardLinkDialog'

type CardDialogProps = {
    board: Board
    /** A blank card in create mode; the card being edited otherwise. */
    card: BoardCard
    columnTitle: string
    mode?: 'edit' | 'create'
    /** A picker to open as soon as the sheet appears, when a menu asked for one. */
    startPicker: 'note' | 'card' | null
    onClose: () => void
    onSave?: (patch: Partial<Pick<BoardCard, 'title' | 'description' | 'links'>>) => Promise<void>
    onCreate?: (draft: {
        title: string
        description: string
        links: BoardCardLink[]
    }) => Promise<void>
    onDelete?: () => void
    onOpenCard: (cardId: string) => void
}

function sameLink(left: BoardCardLink, right: BoardCardLink): boolean {
    if (left.kind === 'note' && right.kind === 'note') return left.noteId === right.noteId
    if (left.kind === 'card' && right.kind === 'card') return left.cardId === right.cardId
    return false
}

export default function CardDialog({
    board,
    card,
    columnTitle,
    mode = 'edit',
    startPicker,
    onClose,
    onSave,
    onCreate,
    onDelete,
    onOpenCard
}: CardDialogProps): JSX.Element {
    const { notes, openNote, scheduledForCard, setSchedule, removeSchedule } = useWorkspace()
    const descriptionId = useId()
    const creating = mode === 'create'
    const scheduleTarget: ScheduleTarget = {
        kind: 'card',
        boardId: board.id,
        cardId: card.id
    }
    const scheduled = creating ? null : scheduledForCard(board.id, card.id)
    const [title, setTitle] = useState(card.title)
    const [description, setDescription] = useState(card.description)
    const [links, setLinks] = useState<BoardCardLink[]>(card.links)
    const [notePickerOpen, setNotePickerOpen] = useState(startPicker === 'note')
    const [cardPickerOpen, setCardPickerOpen] = useState(startPicker === 'card')
    const [scheduleOpen, setScheduleOpen] = useState(false)
    const descriptionRef = useRef<HTMLTextAreaElement>(null)
    const titleRef = useRef<HTMLInputElement>(null)

    const notesById = useMemo(() => new Map(notes.map((note) => [note.id, note])), [notes])
    const atLinkLimit = links.length >= MAX_CARD_LINKS

    useEffect(() => {
        if (!creating) return
        const frame = window.requestAnimationFrame(() => titleRef.current?.focus())
        return () => window.cancelAnimationFrame(frame)
    }, [creating])

    useEffect(() => {
        const node = descriptionRef.current
        if (!node) return
        node.style.height = 'auto'
        node.style.height = `${Math.min(node.scrollHeight, 340)}px`
    }, [description])

    const addLink = (link: BoardCardLink): void => {
        setLinks((current) =>
            current.some((entry) => sameLink(entry, link)) ? current : [...current, link]
        )
    }

    const saveNow = (): Promise<void> | null => {
        if (creating) {
            const empty =
                title.trim().length === 0 && description.trim().length === 0 && links.length === 0
            if (empty || !onCreate) return null
            return onCreate({ title: title.trim() || 'Untitled card', description, links })
        }

        const nextTitle = title.trim() || card.title
        const changed =
            nextTitle !== card.title ||
            description !== card.description ||
            JSON.stringify(links) !== JSON.stringify(card.links)
        return changed && onSave ? onSave({ title: nextTitle, description, links }) : null
    }

    const close = (): void => {
        void saveNow()
        onClose()
    }

    const dismiss = (): void => {
        if (creating) {
            onClose()
            return
        }
        close()
    }

    const leaveForNote = (noteId: string): void => {
        void (async () => {
            await saveNow()
            await openNote(noteId)
        })()
    }

    const leaveForCard = (cardId: string): void => {
        void (async () => {
            await saveNow()
            onOpenCard(cardId)
        })()
    }

    return (
        <>
            <Dialog open onClose={dismiss} className="dialog card-dialog">
                <DialogBackdrop transition className="dialog-backdrop" />
                <div className="dialog-viewport">
                    <DialogPanel transition className="dialog-panel card-sheet">
                        <header className="card-sheet-head">
                            <DialogTitle className="card-sheet-meta">
                                {creating ? 'New card in' : 'Card in'} {columnTitle}
                            </DialogTitle>
                            <input
                                ref={titleRef}
                                className="card-sheet-title"
                                value={title}
                                maxLength={MAX_CARD_TITLE_LENGTH}
                                aria-label="Card title"
                                spellCheck={false}
                                placeholder={creating ? 'What needs doing?' : 'Untitled card'}
                                onChange={(event) => setTitle(event.target.value)}
                                onKeyDown={(event) => {
                                    if (event.key === 'Enter') {
                                        event.preventDefault()
                                        if (creating) {
                                            close()
                                        } else {
                                            event.currentTarget.blur()
                                        }
                                    }
                                }}
                            />
                        </header>

                        <div className="card-sheet-body">
                            <div className="card-sheet-section">
                                <label className="field-label" htmlFor={descriptionId}>
                                    Description
                                </label>
                                <textarea
                                    ref={descriptionRef}
                                    id={descriptionId}
                                    className="card-sheet-description"
                                    value={description}
                                    maxLength={MAX_CARD_DESCRIPTION_LENGTH}
                                    placeholder="Add context, a checklist, or the next step…"
                                    spellCheck
                                    onChange={(event) => setDescription(event.target.value)}
                                />
                            </div>

                            {!creating && (
                                <div className="card-sheet-section">
                                    <div className="card-sheet-section-head">
                                        <p className="field-label">Due date</p>
                                        <button
                                            type="button"
                                            className="card-sheet-add"
                                            onClick={() => setScheduleOpen(true)}
                                        >
                                            <CalendarClock size={12} aria-hidden="true" />
                                            {scheduled ? 'Edit' : 'Add'}
                                        </button>
                                    </div>
                                    {scheduled ? (
                                        <p className="card-sheet-due">
                                            {dueLabel(scheduled.dueDate, scheduled.time)}
                                            {scheduled.recurrence !== 'none' &&
                                                ` · repeats ${scheduled.recurrence}`}
                                        </p>
                                    ) : (
                                        <p className="card-sheet-empty">
                                            No due date yet. Add one to collect this card in
                                            Upcoming.
                                        </p>
                                    )}
                                </div>
                            )}

                            <div className="card-sheet-section">
                                <div className="card-sheet-section-head">
                                    <p className="field-label">
                                        Links
                                        {links.length > 0 && (
                                            <span className="card-sheet-count">{links.length}</span>
                                        )}
                                    </p>
                                    <div className="card-sheet-add-row">
                                        <button
                                            type="button"
                                            className="card-sheet-add"
                                            disabled={atLinkLimit}
                                            title={
                                                atLinkLimit
                                                    ? `A card can hold ${MAX_CARD_LINKS} links.`
                                                    : 'Link a note'
                                            }
                                            onClick={() => setNotePickerOpen(true)}
                                        >
                                            <Link2 size={12} aria-hidden="true" />
                                            Note
                                        </button>
                                        <button
                                            type="button"
                                            className="card-sheet-add"
                                            disabled={atLinkLimit}
                                            title={
                                                atLinkLimit
                                                    ? `A card can hold ${MAX_CARD_LINKS} links.`
                                                    : 'Link another card'
                                            }
                                            onClick={() => setCardPickerOpen(true)}
                                        >
                                            <Plus size={12} aria-hidden="true" />
                                            Card
                                        </button>
                                    </div>
                                </div>

                                {links.length === 0 ? (
                                    <p className="card-sheet-empty">
                                        Link this card to a note or another card to keep the thread.
                                    </p>
                                ) : (
                                    <ul className="card-sheet-links">
                                        {links.map((link, index) => {
                                            const note =
                                                link.kind === 'note'
                                                    ? notesById.get(link.noteId)
                                                    : undefined
                                            const target =
                                                link.kind === 'card'
                                                    ? findCard(board, link.cardId)
                                                    : null
                                            const label =
                                                link.kind === 'note'
                                                    ? note
                                                        ? noteTitle(note)
                                                        : 'Note removed'
                                                    : target
                                                      ? target.card.title
                                                      : 'Card removed'
                                            const missing = link.kind === 'note' ? !note : !target

                                            return (
                                                <li
                                                    className="card-sheet-link"
                                                    key={`${link.kind}-${
                                                        link.kind === 'note'
                                                            ? link.noteId
                                                            : link.cardId
                                                    }`}
                                                >
                                                    <button
                                                        type="button"
                                                        className="card-sheet-link-main"
                                                        disabled={missing}
                                                        title={
                                                            missing
                                                                ? 'This target was removed'
                                                                : `Open ${label}`
                                                        }
                                                        onClick={() => {
                                                            if (link.kind === 'note') {
                                                                if (note) leaveForNote(note.id)
                                                            } else if (target) {
                                                                leaveForCard(target.card.id)
                                                            }
                                                        }}
                                                    >
                                                        {link.kind === 'note' ? (
                                                            <FileText
                                                                size={13}
                                                                aria-hidden="true"
                                                            />
                                                        ) : (
                                                            <SquareKanban
                                                                size={13}
                                                                aria-hidden="true"
                                                            />
                                                        )}
                                                        <span>{label}</span>
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="card-sheet-link-remove"
                                                        aria-label={`Remove link to ${label}`}
                                                        title="Remove link"
                                                        onClick={() =>
                                                            setLinks((current) =>
                                                                current.filter(
                                                                    (_, position) =>
                                                                        position !== index
                                                                )
                                                            )
                                                        }
                                                    >
                                                        <X size={12} aria-hidden="true" />
                                                    </button>
                                                </li>
                                            )
                                        })}
                                    </ul>
                                )}
                            </div>
                        </div>

                        <footer className="card-sheet-foot">
                            {!creating && onDelete && (
                                <button
                                    type="button"
                                    className="card-sheet-delete"
                                    onClick={() => {
                                        onDelete()
                                        onClose()
                                    }}
                                >
                                    <Trash2 size={13} aria-hidden="true" />
                                    Delete card
                                </button>
                            )}
                            {creating && (
                                <button
                                    type="button"
                                    className="button button--secondary button--small"
                                    onClick={onClose}
                                >
                                    Cancel
                                </button>
                            )}
                            <button
                                type="button"
                                className="button button--primary button--small"
                                onClick={close}
                            >
                                {creating ? 'Add card' : 'Done'}
                            </button>
                        </footer>
                    </DialogPanel>
                </div>
            </Dialog>

            <ScheduleDialog
                open={scheduleOpen && !creating}
                target={scheduleTarget}
                title={card.title || 'Untitled card'}
                current={
                    scheduled
                        ? {
                              dueDate: scheduled.dueDate,
                              time: scheduled.time,
                              recurrence: scheduled.recurrence
                          }
                        : null
                }
                onClose={() => setScheduleOpen(false)}
                onSave={(input) => setSchedule(scheduleTarget, input)}
                onRemove={() => removeSchedule(scheduleTarget)}
            />

            <NoteLinkDialog
                open={notePickerOpen}
                excludeNoteId=""
                onClose={() => setNotePickerOpen(false)}
                onPick={(note) => addLink({ kind: 'note', noteId: note.id })}
            />

            <CardLinkDialog
                open={cardPickerOpen}
                board={board}
                excludeCardId={card.id}
                linkedCardIds={links.flatMap((link) => (link.kind === 'card' ? [link.cardId] : []))}
                onClose={() => setCardPickerOpen(false)}
                onPick={(cardId) => addLink({ kind: 'card', cardId })}
            />
        </>
    )
}
