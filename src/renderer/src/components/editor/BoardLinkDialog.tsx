import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react'
import { Columns3, CornerDownLeft, Link2 } from 'lucide-react'
import { useMemo, useState, type JSX, type KeyboardEvent } from 'react'
import { boardCardCount, boardTitle } from '../../../../shared/model/board'
import type { Board } from '../../../../shared/model/board'
import { formatRelativeTime } from '../../lib/format'
import { useWorkspace } from '../../state/workspace'

type BoardLinkDialogProps = {
    open: boolean
    onClose: () => void
    onPick: (board: Board) => void
}

const MAX_RESULTS = 40

export default function BoardLinkDialog({
    open,
    onClose,
    onPick
}: BoardLinkDialogProps): JSX.Element {
    const { boards } = useWorkspace()
    const [query, setQuery] = useState('')
    const [activeIndex, setActiveIndex] = useState(0)

    const close = (): void => {
        setQuery('')
        setActiveIndex(0)
        onClose()
    }

    const matches = useMemo(() => {
        const needle = query.trim().toLowerCase()
        const pool = boards.filter((board) => {
            if (!needle) return true
            return boardTitle(board).toLowerCase().includes(needle)
        })

        return [...pool]
            .sort((a, b) => {
                if (needle) {
                    const aStarts = boardTitle(a).toLowerCase().startsWith(needle)
                    const bStarts = boardTitle(b).toLowerCase().startsWith(needle)
                    if (aStarts !== bStarts) return aStarts ? -1 : 1
                }
                return new Date(b.lastModified).getTime() - new Date(a.lastModified).getTime()
            })
            .slice(0, MAX_RESULTS)
    }, [boards, query])

    const cursor = matches.length === 0 ? 0 : Math.min(activeIndex, matches.length - 1)
    const activeBoard = matches[cursor]

    const choose = (board: Board | undefined): void => {
        if (!board) return
        onPick(board)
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
            choose(activeBoard)
        }
    }

    return (
        <Dialog open={open} onClose={close} className="dialog palette-dialog note-link-dialog">
            <DialogBackdrop transition className="dialog-backdrop palette-backdrop" />
            <div className="palette-viewport">
                <DialogPanel transition className="palette-panel note-link-panel">
                    <DialogTitle className="palette-heading">Link to board</DialogTitle>
                    <div className="palette-input-row">
                        <Link2 size={16} className="palette-search-icon" aria-hidden="true" />
                        <input
                            className="palette-input"
                            type="text"
                            value={query}
                            placeholder="Find a board to link"
                            aria-label="Find a board to link"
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
                        aria-label="Boards to link"
                    >
                        {matches.length === 0 ? (
                            <p className="palette-empty">
                                {query.trim()
                                    ? 'No boards match that search.'
                                    : 'Create a board in the sidebar first.'}
                            </p>
                        ) : (
                            matches.map((board, index) => {
                                const active = index === cursor
                                const cards = boardCardCount(board)
                                return (
                                    <button
                                        key={board.id}
                                        type="button"
                                        role="option"
                                        aria-selected={active}
                                        className="palette-row"
                                        data-active={active ? 'true' : 'false'}
                                        onMouseMove={() => setActiveIndex(index)}
                                        onClick={() => choose(board)}
                                    >
                                        <span className="palette-row-icon" aria-hidden="true">
                                            <Columns3 size={15} />
                                        </span>
                                        <span className="palette-row-text">
                                            <span className="palette-row-title">
                                                {boardTitle(board)}
                                            </span>
                                            <span className="palette-row-description">
                                                {cards} {cards === 1 ? 'card' : 'cards'} ·{' '}
                                                {board.columns.length}{' '}
                                                {board.columns.length === 1 ? 'column' : 'columns'}
                                            </span>
                                        </span>
                                        <span className="palette-row-meta">
                                            {formatRelativeTime(board.lastModified)}
                                        </span>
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
