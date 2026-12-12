import { CalendarClock, ListChecks, Repeat2, SquareKanban } from 'lucide-react'
import { useMemo, type JSX } from 'react'
import { RECURRENCE_SHORT_LABELS } from '../../../../shared/model/schedule'
import { dueBucket, dueLabel } from '../../../../shared/util/schedule'
import { useWorkspace, type UpcomingItem } from '../../state/workspace'

type Group = { key: string; label: string; items: UpcomingItem[] }

function groupByDay(items: UpcomingItem[]): Group[] {
    const groups: Group[] = []

    for (const item of items) {
        const overdue = dueBucket(item.entry.dueDate) === 'overdue'
        // Everything late shares one group; future items keep one group per
        // day, in order, so the agenda reads like a calendar.
        const key = overdue ? 'overdue' : item.entry.dueDate
        const label = overdue ? 'Overdue' : dueLabel(item.entry.dueDate, null)

        const last = groups[groups.length - 1]
        if (last && last.key === key) {
            last.items.push(item)
        } else {
            groups.push({ key, label, items: [item] })
        }
    }

    return groups
}

/**
 * Everything with a date, from notes and boards, as a read-only agenda.
 * Editing a date happens where the item lives: a task row in Tasks, the due
 * date section of a card. A row here only opens its item.
 */
export default function UpcomingList(): JSX.Element {
    const { upcomingItems, revealBlock, openBoardCard, setView } = useWorkspace()

    const groups = useMemo(() => groupByDay(upcomingItems), [upcomingItems])

    const openItem = (item: UpcomingItem): void => {
        if (item.kind === 'task' && item.noteId && item.blockId) {
            void revealBlock(item.noteId, item.blockId)
            return
        }
        if (item.kind === 'card' && item.boardId && item.cardId) {
            void openBoardCard(item.boardId, item.cardId)
        }
    }

    if (upcomingItems.length === 0) {
        return (
            <div className="list-empty" role="status">
                <CalendarClock className="list-empty-icon" size={22} aria-hidden="true" />
                <h2>Nothing due yet</h2>
                <p>
                    Give a checkbox in Tasks or a board card a due date and it will collect here, in
                    order, with an optional reminder at the time you choose.
                </p>
                <button
                    type="button"
                    className="button button--secondary button--small"
                    onClick={() => void setView('tasks')}
                >
                    <ListChecks size={14} aria-hidden="true" />
                    Browse tasks
                </button>
            </div>
        )
    }

    return (
        <div className="upcoming-list" aria-label="Upcoming agenda">
            {groups.map((group) => (
                <section className="agenda-group" key={group.key}>
                    <p className="notes-section-label">{group.label}</p>
                    {group.items.map((item) => {
                        const time = item.entry.time
                        const repeating = item.entry.recurrence !== 'none'
                        return (
                            <button
                                type="button"
                                className="agenda-row"
                                key={item.key}
                                data-overdue={
                                    dueBucket(item.entry.dueDate) === 'overdue' ? 'true' : 'false'
                                }
                                title={`Open ${item.title}`}
                                onClick={() => openItem(item)}
                            >
                                <span className="agenda-icon" aria-hidden="true">
                                    {item.kind === 'task' ? (
                                        <ListChecks size={13} />
                                    ) : (
                                        <SquareKanban size={13} />
                                    )}
                                </span>
                                <span className="agenda-main">
                                    <span className="agenda-title">{item.title}</span>
                                    <span className="agenda-subtitle">{item.subtitle}</span>
                                </span>
                                <span className="agenda-meta">
                                    {time && <span className="agenda-time">{time}</span>}
                                    {repeating && (
                                        <span
                                            className="agenda-repeat"
                                            title={RECURRENCE_SHORT_LABELS[item.entry.recurrence]}
                                        >
                                            <Repeat2 size={11} aria-hidden="true" />
                                            {RECURRENCE_SHORT_LABELS[item.entry.recurrence]}
                                        </span>
                                    )}
                                </span>
                            </button>
                        )
                    })}
                </section>
            ))}
        </div>
    )
}
