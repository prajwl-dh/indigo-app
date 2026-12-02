import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react'
import { CornerDownLeft, SquareKanban } from 'lucide-react'
import { useMemo, useState, type JSX, type KeyboardEvent } from 'react'
import type { Board } from '../../../../shared/model/board'
import { boardTitle } from '../../../../shared/model/board'

type CardLinkDialogProps = {
    open: boolean
    board: Board
    /** The card doing the linking; it cannot link to itself. */
    excludeCardId: string
    /** Cards already linked, so the list never offers a duplicate. */
    linkedCardIds: string[]
    onClose: () => void
    onPick: (cardId: string) => void
}

const MAX_RESULTS = 40

type CardOption = {
    id: string
    title: string
    description: string
    columnTitle: string
}

export default function CardLinkDialog({
    open,
    board,
    excludeCardId,
    linkedCardIds,
    onClose,
    onPick
}: CardLinkDialogProps): JSX.Element {
    const [query, setQuery] = useState('')
    const [activeIndex, setActiveIndex] = useState(0)

    const close = (): void => {
        setQuery('')
        setActiveIndex(0)
        onClose()
    }

    const matches = useMemo(() => {
        const needle = query.trim().toLowerCase()
        const excluded = new Set([excludeCardId, ...linkedCardIds])
        const pool: CardOption[] = board.columns.flatMap((column) =>
            column.cards
                .filter((card) => !excluded.has(card.id))
                .map((card) => ({
                    id: card.id,
                    title: card.title.trim() || 'Untitled card',
                    description: card.description,
                    columnTitle: column.title
                }))
        )

        return pool
            .filter((card) => {
                if (!needle) return true
                return (
                    card.title.toLowerCase().includes(needle) ||
                    card.description.toLowerCase().includes(needle)
                )
            })
            .slice(0, MAX_RESULTS)
    }, [board, excludeCardId, linkedCardIds, query])

    const cursor = matches.length === 0 ? 0 : Math.min(activeIndex, matches.length - 1)
    const activeCard = matches[cursor]

    const choose = (card: CardOption | undefined): void => {
        if (!card) return
        onPick(card.id)
        close()
    }

    const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
        if (event.key === 'ArrowDown') {
            event.preventDefault()
            if (matches.length === 0) return
            setActiveIndex((current) => (current + 1) % matches.length)
            return
        }

        if (event.key === 'ArrowUp') {
            event.preventDefault()
            if (matches.length === 0) return
            setActiveIndex((current) => (current - 1 + matches.length) % matches.length)
            return
        }

        if (event.key === 'Enter') {
            event.preventDefault()
            choose(activeCard)
        }
    }

    return (
        <Dialog open={open} onClose={close} className="dialog palette-dialog card-link-dialog">
            <DialogBackdrop transition className="dialog-backdrop palette-backdrop" />
            <div className="palette-viewport">
                <DialogPanel transition className="palette-panel note-link-panel">
                    <DialogTitle className="palette-heading">
                        Link a card on {boardTitle(board)}
                    </DialogTitle>
                    <div className="palette-input-row">
                        <SquareKanban
                            size={16}
                            className="palette-search-icon"
                            aria-hidden="true"
                        />
                        <input
                            className="palette-input"
                            type="text"
                            value={query}
                            placeholder="Find a card to link"
                            aria-label="Find a card to link"
                            autoComplete="off"
                            spellCheck={false}
                            autoFocus
                            onChange={(event) => {
                                setQuery(event.target.value)
                                setActiveIndex(0)
                            }}
                            onKeyDown={handleKeyDown}
                        />
                        <kbd className="palette-key" aria-hidden="true">
                            Esc
                        </kbd>
                    </div>

                    <div
                        className="palette-list note-link-list"
                        role="listbox"
                        aria-label="Cards to link"
                    >
                        {matches.length === 0 ? (
                            <p className="palette-empty">
                                {query.trim()
                                    ? 'No cards match that search.'
                                    : 'Add another card to this board to link it here.'}
                            </p>
                        ) : (
                            matches.map((card, index) => {
                                const active = index === cursor
                                return (
                                    <button
                                        key={card.id}
                                        type="button"
                                        role="option"
                                        aria-selected={active}
                                        className="palette-row"
                                        data-active={active ? 'true' : 'false'}
                                        onMouseMove={() => setActiveIndex(index)}
                                        onClick={() => choose(card)}
                                    >
                                        <span className="palette-row-icon" aria-hidden="true">
                                            <SquareKanban size={15} />
                                        </span>
                                        <span className="palette-row-text">
                                            <span className="palette-row-title">{card.title}</span>
                                            <span className="palette-row-description">
                                                {card.description
                                                    ? card.description.split('\n')[0]
                                                    : 'No description yet'}
                                            </span>
                                        </span>
                                        <span className="palette-row-meta">{card.columnTitle}</span>
                                        {active && (
                                            <CornerDownLeft
                                                size={13}
                                                className="palette-row-enter"
                                                aria-hidden="true"
                                            />
                                        )}
                                    </button>
                                )
                            })
                        )}
                    </div>

                    <p className="palette-foot">
                        <span>
                            <kbd className="palette-key">↑</kbd>
                            <kbd className="palette-key">↓</kbd> to move
                        </span>
                        <span>
                            <kbd className="palette-key">↵</kbd> to link
                        </span>
                    </p>
                </DialogPanel>
            </div>
        </Dialog>
    )
}
