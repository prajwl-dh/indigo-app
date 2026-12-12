import { ipcMain } from 'electron'
import type { BoardCreateInput } from '../../shared/ipc'
import type { BoardPatch } from '../../shared/model/board'
import { BoardsStore } from '../storage/boardsStore'
import type { ScheduleStore } from '../storage/scheduleStore'
import { boardsDirectory } from '../storage/paths'
import { friendlyError } from './errors'

function isBoardPatch(value: unknown): value is BoardPatch {
    return !!value && typeof value === 'object' && typeof (value as BoardPatch).id === 'string'
}

export async function boardsHandler(schedule: ScheduleStore): Promise<BoardsStore> {
    const store = new BoardsStore(boardsDirectory())
    await store.init()

    ipcMain.handle('boards:list', async () => {
        try {
            return await store.listBoards()
        } catch (error) {
            console.error('[boards:list]', error)
            throw friendlyError(error, 'Could not read your boards folder.')
        }
    })

    ipcMain.handle('boards:get', async (_event, id: unknown) => {
        if (typeof id !== 'string') throw new Error('A board identifier is required.')
        try {
            return await store.getBoard(id)
        } catch (error) {
            console.error('[boards:get]', error)
            throw friendlyError(error, 'Could not open that board.')
        }
    })

    ipcMain.handle('boards:create', async (_event, input: unknown) => {
        const options: BoardCreateInput =
            input && typeof input === 'object' ? (input as BoardCreateInput) : {}
        try {
            return await store.createBoard({
                title: typeof options.title === 'string' ? options.title : undefined,
                columns: Array.isArray(options.columns)
                    ? options.columns.filter((title): title is string => typeof title === 'string')
                    : undefined
            })
        } catch (error) {
            console.error('[boards:create]', error)
            throw friendlyError(error, 'Could not create a new board.')
        }
    })

    ipcMain.handle('boards:update', async (_event, patch: unknown) => {
        if (!isBoardPatch(patch)) {
            throw new Error('A board identifier is required.')
        }
        try {
            return await store.updateBoard(patch)
        } catch (error) {
            console.error('[boards:update]', error)
            throw friendlyError(error, 'Could not save this board.')
        }
    })

    ipcMain.handle('boards:delete', async (_event, id: unknown) => {
        if (typeof id !== 'string') throw new Error('A board identifier is required.')
        try {
            const deleted = await store.deleteBoard(id)
            if (deleted) await schedule.clearForBoard(id)
            return deleted
        } catch (error) {
            console.error('[boards:delete]', error)
            throw friendlyError(error, 'Could not delete that board.')
        }
    })

    return store
}
