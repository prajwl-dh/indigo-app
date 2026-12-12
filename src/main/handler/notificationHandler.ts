import { app, Notification } from 'electron'
import type { ScheduleTarget } from '../../shared/model/schedule'
import { dueAt } from '../../shared/util/schedule'
import type { ScheduleStore } from '../storage/scheduleStore'

const POLL_MS = 30_000
/** Old overdue dates are not announced on launch; only recent ones are. */
const MAX_LATE_MS = 6 * 60 * 60 * 1000

export function registerNotificationHandler(
    store: ScheduleStore,
    resolveTitle: (target: ScheduleTarget) => Promise<string>
): void {
    if (!Notification.isSupported()) return

    let busy = false
    const check = async (): Promise<void> => {
        if (busy) return
        busy = true
        try {
            const at = Date.now()
            const due = (await store.dueReminders(at)).filter(
                (entry) => dueAt(entry.dueDate, entry.time) >= at - MAX_LATE_MS
            )

            for (const entry of due) {
                const label = await resolveTitle(entry.target).catch(() => 'An item is due')
                new Notification({
                    title: entry.target.kind === 'task' ? 'Task due' : 'Card due',
                    body: label
                }).show()

                // A one-off reminder is announced once. A repeating one moves
                // to its next occurrence, so the series keeps going.
                if (entry.recurrence === 'none') {
                    await store.markNotified(entry.id)
                } else {
                    await store.complete(entry.id)
                }
            }
        } catch (error) {
            console.warn('[notifications] could not check due dates', error)
        } finally {
            busy = false
        }
    }

    const timer = setInterval(() => void check(), POLL_MS)
    timer.unref?.()
    app.on('before-quit', () => clearInterval(timer))
    void check()
}
