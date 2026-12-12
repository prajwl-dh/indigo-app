import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react'
import { X } from 'lucide-react'
import { useEffect, useId, useState, type JSX } from 'react'
import {
    RECURRENCES,
    RECURRENCE_LABELS,
    type Recurrence,
    type ScheduleInput,
    type ScheduleTarget
} from '../../../shared/model/schedule'
import { isDueDate, isTimeValue, toISODate } from '../../../shared/util/schedule'
import { messageFromError } from '../lib/errors'

type ScheduleDialogProps = {
    open: boolean
    target: ScheduleTarget
    title: string
    current: ScheduleInput | null
    onClose: () => void
    onSave: (input: ScheduleInput) => Promise<unknown>
    onRemove?: () => Promise<unknown>
}

export default function ScheduleDialog({
    open,
    title,
    current,
    onClose,
    onSave,
    onRemove
}: ScheduleDialogProps): JSX.Element {
    const dateId = useId()
    const timeId = useId()
    const repeatId = useId()

    const [dueDate, setDueDate] = useState(() => current?.dueDate ?? toISODate(new Date()))
    const [time, setTime] = useState(() => current?.time ?? '')
    const [recurrence, setRecurrence] = useState<Recurrence>(() => current?.recurrence ?? 'none')
    const [error, setError] = useState<string | null>(null)
    const [pending, setPending] = useState(false)

    useEffect(() => {
        if (!open) return
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setDueDate(current?.dueDate ?? toISODate(new Date()))
        setTime(current?.time ?? '')
        setRecurrence(current?.recurrence ?? 'none')
        setError(null)
        setPending(false)
    }, [open, current?.dueDate, current?.time, current?.recurrence])

    const save = async (): Promise<void> => {
        if (!isDueDate(dueDate)) {
            setError('Choose a valid due date.')
            return
        }
        if (time && !isTimeValue(time)) {
            setError('Choose a valid time.')
            return
        }

        setPending(true)
        setError(null)
        try {
            await onSave({ dueDate, time: time || null, recurrence })
            onClose()
        } catch (caught) {
            setError(messageFromError(caught, 'Could not save that due date.'))
        } finally {
            setPending(false)
        }
    }

    const remove = async (): Promise<void> => {
        if (!onRemove) return
        setPending(true)
        setError(null)
        try {
            await onRemove()
            onClose()
        } catch (caught) {
            setError(messageFromError(caught, 'Could not remove that due date.'))
        } finally {
            setPending(false)
        }
    }

    return (
        <Dialog
            open={open}
            onClose={pending ? () => undefined : onClose}
            className="dialog schedule-dialog"
        >
            <DialogBackdrop transition className="dialog-backdrop" />
            <div className="dialog-viewport">
                <DialogPanel transition className="dialog-panel schedule-panel">
                    <header className="schedule-head">
                        <div>
                            <DialogTitle className="dialog-title">Due date</DialogTitle>
                            <p className="schedule-subtitle">{title}</p>
                        </div>
                        <button
                            type="button"
                            className="icon-button icon-button--small"
                            aria-label="Close"
                            title="Close"
                            disabled={pending}
                            onClick={onClose}
                        >
                            <X size={15} />
                        </button>
                    </header>

                    <div className="schedule-body">
                        <div className="schedule-field">
                            <label className="field-label" htmlFor={dateId}>
                                Due date
                            </label>
                            <input
                                id={dateId}
                                className="schedule-input"
                                type="date"
                                value={dueDate}
                                disabled={pending}
                                onChange={(event) => setDueDate(event.target.value)}
                            />
                        </div>

                        <div className="schedule-field">
                            <label className="field-label" htmlFor={timeId}>
                                Time
                            </label>
                            <input
                                id={timeId}
                                className="schedule-input"
                                type="time"
                                value={time}
                                disabled={pending}
                                onChange={(event) => setTime(event.target.value)}
                            />
                            <p className="schedule-hint">
                                Add a time and Indigo will remind you when it arrives.
                            </p>
                        </div>

                        <div className="schedule-field">
                            <label className="field-label" htmlFor={repeatId}>
                                Repeat
                            </label>
                            <select
                                id={repeatId}
                                className="schedule-input"
                                value={recurrence}
                                disabled={pending}
                                onChange={(event) =>
                                    setRecurrence(event.target.value as Recurrence)
                                }
                            >
                                {RECURRENCES.map((value) => (
                                    <option key={value} value={value}>
                                        {RECURRENCE_LABELS[value]}
                                    </option>
                                ))}
                            </select>
                        </div>

                        {error && (
                            <p className="form-error" role="alert">
                                {error}
                            </p>
                        )}
                    </div>

                    <footer className="schedule-foot">
                        {current && onRemove && (
                            <button
                                type="button"
                                className="button button--secondary button--small"
                                disabled={pending}
                                onClick={() => void remove()}
                            >
                                Remove date
                            </button>
                        )}
                        <div className="schedule-foot-actions">
                            <button
                                type="button"
                                className="button button--secondary button--small"
                                disabled={pending}
                                onClick={onClose}
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                className="button button--primary button--small"
                                disabled={pending}
                                onClick={() => void save()}
                            >
                                {pending ? 'Saving…' : 'Save'}
                            </button>
                        </div>
                    </footer>
                </DialogPanel>
            </div>
        </Dialog>
    )
}
