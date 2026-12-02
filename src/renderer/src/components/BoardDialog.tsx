import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react'
import { useEffect, useId, useRef, useState, type FormEvent, type JSX } from 'react'
import { MAX_BOARD_TITLE_LENGTH } from '../../../shared/model/board'
import { messageFromError } from '../lib/errors'

type BoardDialogProps = {
    open: boolean
    initialTitle?: string
    onClose: () => void
    onSubmit: (title: string) => Promise<void>
}

export default function BoardDialog({
    open,
    initialTitle = '',
    onClose,
    onSubmit
}: BoardDialogProps): JSX.Element {
    const inputId = useId()
    const inputRef = useRef<HTMLInputElement>(null)
    const [title, setTitle] = useState(initialTitle)
    const [pending, setPending] = useState(false)
    const [error, setError] = useState<string | null>(null)

    useEffect(() => {
        if (!open) return
        const frame = window.requestAnimationFrame(() => {
            inputRef.current?.focus()
            inputRef.current?.select()
        })
        return () => window.cancelAnimationFrame(frame)
    }, [open])

    const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
        event.preventDefault()
        const next = title.trim()
        if (!next) {
            setError('Give the board a name first.')
            return
        }

        setPending(true)
        setError(null)
        try {
            await onSubmit(next)
            onClose()
        } catch (caught) {
            setError(messageFromError(caught, 'Could not save that board.'))
        } finally {
            setPending(false)
        }
    }

    return (
        <Dialog open={open} onClose={pending ? () => undefined : onClose} className="dialog">
            <DialogBackdrop transition className="dialog-backdrop" />
            <div className="dialog-viewport">
                <DialogPanel transition className="dialog-panel">
                    <DialogTitle className="dialog-title">Rename board</DialogTitle>
                    <p className="dialog-description">The name shown in your sidebar.</p>
                    <form onSubmit={(event) => void submit(event)} className="dialog-form">
                        <label className="field-label" htmlFor={inputId}>
                            Board name
                        </label>
                        <input
                            ref={inputRef}
                            id={inputId}
                            className="text-input"
                            value={title}
                            maxLength={MAX_BOARD_TITLE_LENGTH}
                            onChange={(event) => setTitle(event.target.value)}
                            placeholder="e.g. Editorial calendar"
                            autoComplete="off"
                            spellCheck={false}
                        />
                        {error && (
                            <p className="form-error" role="alert">
                                {error}
                            </p>
                        )}
                        <div className="dialog-actions">
                            <button
                                type="button"
                                className="button button--secondary"
                                onClick={onClose}
                                disabled={pending}
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                className="button button--primary"
                                disabled={pending || title.trim().length === 0}
                            >
                                {pending ? 'Renaming…' : 'Rename board'}
                            </button>
                        </div>
                    </form>
                </DialogPanel>
            </div>
        </Dialog>
    )
}
