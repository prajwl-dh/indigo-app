import { electronAPI } from '@electron-toolkit/preload'
import { contextBridge, ipcRenderer } from 'electron'
import type { IpcArgs, IpcChannel, IpcEvent, IpcEventPayload, IpcResult } from '../shared/ipc'

function invoke<Channel extends IpcChannel>(
    channel: Channel,
    ...args: IpcArgs<Channel>
): Promise<IpcResult<Channel>> {
    return ipcRenderer.invoke(channel, ...args)
}

function on<Event extends IpcEvent>(
    channel: Event,
    callback: (payload: IpcEventPayload<Event>) => void
): () => void {
    const listener = (_event: Electron.IpcRendererEvent, payload: IpcEventPayload<Event>): void => {
        callback(payload)
    }
    ipcRenderer.on(channel, listener)
    return () => ipcRenderer.removeListener(channel, listener)
}

const themeApi = {
    get: () => invoke('theme:get'),
    set: (theme: IpcArgs<'theme:set'>[0]) => invoke('theme:set', theme),
    onChanged: (callback: (change: IpcEventPayload<'theme:changed'>) => void): (() => void) =>
        on('theme:changed', callback)
}

const notesApi = {
    list: () => invoke('notes:list'),
    get: (id: string) => invoke('notes:get', id),
    create: (input?: IpcArgs<'notes:create'>[0]) => invoke('notes:create', input),
    update: (patch: IpcArgs<'notes:update'>[0]) => invoke('notes:update', patch),
    duplicate: (id: string) => invoke('notes:duplicate', id),
    delete: (id: string) => invoke('notes:delete', id),
    emptyTrash: () => invoke('notes:empty-trash'),
    /** Writes the note in the chosen format and returns where it landed. */
    exportNote: (id: string, format: IpcArgs<'notes:export'>[1]) =>
        invoke('notes:export', id, format)
}

const historyApi = {
    list: (noteId: string) => invoke('history:list', noteId),
    restore: (noteId: string, revisionId: string) => invoke('history:restore', noteId, revisionId)
}

const scheduleApi = {
    list: () => invoke('schedule:list'),
    upsert: (target: IpcArgs<'schedule:upsert'>[0], input: IpcArgs<'schedule:upsert'>[1]) =>
        invoke('schedule:upsert', target, input),
    remove: (target: IpcArgs<'schedule:remove'>[0]) => invoke('schedule:remove', target)
}

const boardsApi = {
    list: () => invoke('boards:list'),
    get: (id: string) => invoke('boards:get', id),
    create: (input?: IpcArgs<'boards:create'>[0]) => invoke('boards:create', input),
    update: (patch: IpcArgs<'boards:update'>[0]) => invoke('boards:update', patch),
    delete: (id: string) => invoke('boards:delete', id)
}

const savedSearchesApi = {
    list: () => invoke('saved-searches:list'),
    create: (name: string, query: string) => invoke('saved-searches:create', name, query),
    rename: (id: string, name: string) => invoke('saved-searches:rename', id, name),
    delete: (id: string) => invoke('saved-searches:delete', id)
}

const tagsApi = {
    list: () => invoke('tags:list'),
    create: (name: string) => invoke('tags:create', name),
    rename: (oldName: string, nextName: string) => invoke('tags:rename', oldName, nextName),
    delete: (name: string) => invoke('tags:delete', name)
}

const storageApi = {
    getInfo: () => invoke('storage:info'),
    openFolder: () => invoke('storage:open-folder')
}

const windowApi = {
    minimize: () => invoke('window:minimize'),
    toggleMaximize: () => invoke('window:toggle-maximize'),
    close: () => invoke('window:close'),
    isMaximized: () => invoke('window:is-maximized'),
    onMaximizedChanged: (callback: (maximized: boolean) => void): (() => void) =>
        on('window:maximized-changed', callback)
}

const appApi = {
    softReset: () => invoke('app:soft-reset'),
    hardReset: () => invoke('app:hard-reset'),
    /**
     * Main asks the renderer to finish saving before quitting or closing.
     * The callback must resolve only after pending writes have settled; any
     * rejection is reported back so main can warn instead of claiming success.
     */
    onFlushRequest: (callback: () => Promise<void> | void): (() => void) => {
        const listener = async (
            _event: Electron.IpcRendererEvent,
            requestId: IpcEventPayload<'app:flush'>
        ): Promise<void> => {
            if (typeof requestId !== 'string') return

            let error: string | null = null
            try {
                await callback()
            } catch (caught) {
                error = caught instanceof Error ? caught.message : String(caught)
            }

            try {
                ipcRenderer.send('app:flush-complete', requestId, error)
            } catch {
                // The window may already be gone; main will time out safely.
            }
        }

        ipcRenderer.on('app:flush', listener)
        return () => ipcRenderer.removeListener('app:flush', listener)
    }
}

const menuApi = {
    onNewNote: (callback: () => void): (() => void) => on('menu:new-note', callback),
    onSearch: (callback: () => void): (() => void) => on('menu:search', callback),
    onSave: (callback: () => void): (() => void) => on('menu:save', callback),
    onExport: (callback: () => void): (() => void) => on('menu:export', callback)
}

const updatesApi = {
    getVersion: () => invoke('updates:version'),
    check: (force?: boolean) => invoke('updates:check', force === true),
    download: () => invoke('updates:download'),
    install: () => invoke('updates:install'),
    openRelease: () => invoke('updates:open-release'),
    onProgress: (callback: (progress: IpcEventPayload<'updates:progress'>) => void): (() => void) =>
        on('updates:progress', callback),
    onInstallState: (
        callback: (state: IpcEventPayload<'updates:install-state'>) => void
    ): (() => void) => on('updates:install-state', callback)
}

const indigoApi = {
    platform: process.platform as string,
    app: appApi,
    theme: themeApi,
    notes: notesApi,
    history: historyApi,
    schedule: scheduleApi,
    boards: boardsApi,
    savedSearches: savedSearchesApi,
    tags: tagsApi,
    storage: storageApi,
    window: windowApi,
    menu: menuApi,
    updates: updatesApi
}

export type IndigoApi = typeof indigoApi

if (process.contextIsolated) {
    try {
        contextBridge.exposeInMainWorld('electron', electronAPI)
        contextBridge.exposeInMainWorld('indigo', indigoApi)
    } catch (error) {
        console.error(error)
    }
} else {
    // @ts-ignore (defined in d.ts)
    window.electron = electronAPI
    // @ts-ignore (defined in d.ts)
    window.indigo = indigoApi
}
