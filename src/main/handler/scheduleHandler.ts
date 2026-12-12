import { ipcMain } from 'electron'
import type { ScheduleInput, ScheduleTarget } from '../../shared/model/schedule'
import { isScheduleTarget } from '../../shared/model/schedule'
import type { ScheduleStore } from '../storage/scheduleStore'
import { friendlyError } from './errors'

function isScheduleInput(value: unknown): value is ScheduleInput {
    if (!value || typeof value !== 'object') return false
    const input = value as Record<string, unknown>
    return (
        typeof input.dueDate === 'string' &&
        (input.time === null || typeof input.time === 'string') &&
        ['none', 'daily', 'weekly', 'monthly'].includes(String(input.recurrence))
    )
}

export function scheduleHandler(store: ScheduleStore): void {
    ipcMain.handle('schedule:list', async () => {
        try {
            return await store.list()
        } catch (error) {
            console.error('[schedule:list]', error)
            throw friendlyError(error, 'Could not read your due dates.')
        }
    })

    ipcMain.handle('schedule:upsert', async (_event, target: unknown, input: unknown) => {
        if (!isScheduleTarget(target) || !isScheduleInput(input)) {
            throw new Error('That item or due date is not valid.')
        }
        try {
            return await store.upsert(target, input)
        } catch (error) {
            console.error('[schedule:upsert]', error)
            throw friendlyError(error, 'Could not save that due date.')
        }
    })

    ipcMain.handle('schedule:remove', async (_event, target: unknown) => {
        if (!isScheduleTarget(target)) throw new Error('That item is not valid.')
        try {
            return await store.remove(target as ScheduleTarget)
        } catch (error) {
            console.error('[schedule:remove]', error)
            throw friendlyError(error, 'Could not remove that due date.')
        }
    })
}
