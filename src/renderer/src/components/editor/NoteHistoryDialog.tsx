import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react'
import { History, RotateCcw, X } from 'lucide-react'
import { useEffect, useMemo, useState, type JSX } from 'react'
import type { NoteRevision } from '../../../../shared/model/history'
import { countWords, extractPlainText, previewBlocks } from '../../../../shared/util/noteDocument'
import { countLabel, formatExactTime } from '../../lib/format'
import { messageFromError } from '../../lib/errors'
import { useWorkspace } from '../../state/workspace'

type NoteHistoryDialogProps = {
    open: boolean
    noteId: string
    noteTitle: string
    onClose: () => void
}

function excerpt(body: string): string {
    const text = extractPlainText(body)
    if (!text) return 'No text in this version'
    return text.length > 90 ? `${text.slice(0, 90).trimEnd()}…` : text
}

export default function NoteHistoryDialog({
    open,
    noteId,
    noteTitle: title,
    onClose
}: NoteHistoryDialogProps): JSX.Element {
    const { listHistory, restoreHistory } = useWorkspace()
    const [revisions, setRevisions] = useState<NoteRevision[]>([])
    const [activeId, setActiveId] = useState<string | null>(null)
    const [loading, setLoading] = useState(true)
    const [pending, setPending] = useState(false)
    const [error, setError] = useState<string | null>(null)

    // The dialog is only mounted while it is open, so the initial loading
    // state is correct and no synchronous state change is needed here.
    useEffect(() => {
        let alive = true

        void listHistory(noteId)
            .then((items) => {
                if (!alive) return
                setRevisions(items)
                setActiveId(items[0]?.id ?? null)
            })
            .catch((caught) => {
                if (alive) setError(messageFromError(caught, 'Could not read this note’s history.'))
            })
            .finally(() => {
                if (alive) setLoading(false)
            })

        return () => {
            alive = false
        }
    }, [listHistory, noteId])

    const active = useMemo(
        () => revisions.find((revision) => revision.id === activeId) ?? null,
        [activeId, revisions]
    )
    const blocks = useMemo(() => previewBlocks(active?.body), [active?.body])

    const restore = async (): Promise<void> => {
        if (!active) return
        setPending(true)
        setError(null)
        try {
            const restored = await restoreHistory(noteId, active.id)
            if (restored) onClose()
        } catch (caught) {
            setError(messageFromError(caught, 'Could not restore that version.'))
        } finally {
            setPending(false)
        }
    }

    return (
        <Dialog open={open} onClose={pending ? () => undefined : onClose} className="dialog">
            <DialogBackdrop transition className="dialog-backdrop" />
            <div className="dialog-viewport history-viewport">
                <DialogPanel transition className="dialog-panel history-panel">
                    <header className="history-head">
                        <div>
                            <DialogTitle className="dialog-title">Version history</DialogTitle>
                            <p className="history-subtitle">
                                {title || 'Untitled note'}
                                {!loading && revisions.length > 0 && (
                                    <>
                                        {' · '}
                                        {countLabel(revisions.length, 'saved version')}
                                    </>
                                )}
                            </p>
                        </div>
                        <button
                            type="button"
                            className="icon-button icon-button--small"
                            aria-label="Close version history"
                            title="Close"
                            disabled={pending}
                            onClick={onClose}
                        >
                            <X size={15} />
                        </button>
                    </header>

                    <div className="history-body">
                        <div className="history-timeline" aria-label="Saved versions">
                            {loading ? (
                                <p className="history-note">Reading saved versions…</p>
                            ) : revisions.length === 0 ? (
                                <div className="history-note">
                                    <History size={22} aria-hidden="true" />
                                    <p>No saved versions yet.</p>
                                    <span>
                                        Earlier text is saved as you keep writing this note.
                                    </span>
                                </div>
                            ) : (
                                <div className="history-rows">
                                    {revisions.map((revision) => (
                                        <button
                                            type="button"
                                            key={revision.id}
                                            className="history-row"
                                            data-active={
                                                revision.id === activeId ? 'true' : 'false'
                                            }
                                            aria-pressed={revision.id === activeId}
                                            onClick={() => setActiveId(revision.id)}
                                        >
                                            <span className="history-row-time">
                                                {formatExactTime(revision.capturedAt)}
                                            </span>
                                            <span className="history-row-title">
                                                {revision.title.trim() || 'Untitled note'}
                                            </span>
                                            <span className="history-row-excerpt">
                                                {excerpt(revision.body)}
                                            </span>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>

                        <div className="history-preview">
                            <div className="history-sheet">
                                {active ? (
                                    <>
                                        <h3 className="history-sheet-title">
                                            {active.title.trim() || 'Untitled note'}
                                        </h3>
                                        <p className="history-sheet-meta">
                                            {formatExactTime(active.capturedAt)} ·{' '}
                                            {countLabel(
                                                countWords(extractPlainText(active.body)),
                                                'word'
                                            )}
                                        </p>
                                        <div className="history-sheet-body">
                                            {blocks.length > 0 ? (
                                                blocks.map((block, index) => (
                                                    <p
                                                        key={index}
                                                        className={`history-sheet-block history-sheet-block--${block.kind}`}
                                                    >
                                                        {block.text}
                                                    </p>
                                                ))
                                            ) : (
                                                <p className="history-sheet-empty">
                                                    No text in this version.
                                                </p>
                                            )}
                                        </div>
                                    </>
                                ) : (
                                    <p className="history-sheet-empty">
                                        Choose a version to preview it.
                                    </p>
                                )}
                            </div>
                        </div>
                    </div>

                    {error && (
                        <p className="form-error history-error" role="alert">
                            {error}
                        </p>
                    )}

                    <footer className="history-foot">
                        <button
                            type="button"
                            className="button button--secondary button--small"
                            disabled={pending}
                            onClick={onClose}
                        >
                            Close
                        </button>
                        <button
                            type="button"
                            className="button button--primary button--small"
                            disabled={!active || pending}
                            onClick={() => void restore()}
                        >
                            <RotateCcw size={13} aria-hidden="true" />
                            {pending ? 'Restoring…' : 'Restore this version'}
                        </button>
                    </footer>
                </DialogPanel>
            </div>
        </Dialog>
    )
}
