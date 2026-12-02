import { ipcMain } from 'electron'
import type { BoardPatch } from '../../shared/model/board'
import { BoardsStore } from '../storage/boardsStore'
import { boardsDirectory } from '../storage/paths'

function friendlyError(error: unknown, fallback: string): Error {
    if (error instanceof Error && error.message) return error
    return new Error(fallback)
}

export async function boardsHandler(): Promise<BoardsStore> {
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
        const options =
            input && typeof input === 'object'
                ? (input as { title?: unknown; columns?: unknown })
                : {}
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
        if (!patch || typeof patch !== 'object' || typeof (patch as BoardPatch).id !== 'string') {
            throw new Error('A board identifier is required.')
        }
        try {
            return await store.updateBoard(patch as BoardPatch)
        } catch (error) {
            console.error('[boards:update]', error)
            throw friendlyError(error, 'Could not save this board.')
        }
    })

    ipcMain.handle('boards:delete', async (_event, id: unknown) => {
        if (typeof id !== 'string') throw new Error('A board identifier is required.')
        try {
            return await store.deleteBoard(id)
        } catch (error) {
            console.error('[boards:delete]', error)
            throw friendlyError(error, 'Could not delete that board.')
        }
    })

    return store
}
