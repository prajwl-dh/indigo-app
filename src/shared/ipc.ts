import type { Board, BoardPatch, Boards } from './model/board'
import type {
    Note,
    NoteExport,
    NotePatch,
    NoteTransferFormat,
    Notes,
    SavedSearch,
    SavedSearches,
    StorageInfo,
    Tag,
    Tags
} from './model/note'
import type { NoteColor } from './model/noteColor'
import type { NoteRevisions } from './model/history'
import type {
    ScheduleInput,
    ScheduledEntries,
    ScheduledEntry,
    ScheduleTarget
} from './model/schedule'
import type { ResolvedTheme, Theme } from './model/theme'
import type {
    UpdateCheckResult,
    UpdateDownloadResult,
    UpdateInstallState,
    UpdateProgress
} from './model/update'

/**
 * The one description of what crosses the preload seam. Main handlers and the
 * preload adapters both read these types, so a channel's arguments and result
 * cannot drift apart silently.
 */

export type ThemeChange = { theme: Theme; resolved: ResolvedTheme }

export type NoteCreateInput = {
    isFavorite?: boolean
    tags?: string[]
    color?: NoteColor | null
}

export type BoardCreateInput = { title?: string; columns?: string[] }

type Call<Args extends unknown[], Result> = { args: Args; result: Result }

/** Request/response calls, by channel. */
export type IpcCalls = {
    'theme:get': Call<[], Theme>
    'theme:set': Call<[theme: Theme], Theme>

    'notes:list': Call<[], Notes>
    'notes:get': Call<[id: string], Note | null>
    'notes:create': Call<[input?: NoteCreateInput], Note>
    'notes:update': Call<[patch: NotePatch], Note>
    'notes:duplicate': Call<[id: string], Note>
    'notes:delete': Call<[id: string], boolean>
    'notes:empty-trash': Call<[], number>
    'notes:export': Call<[id: string, format: NoteTransferFormat], NoteExport>

    'history:list': Call<[noteId: string], NoteRevisions>
    'history:restore': Call<[noteId: string, revisionId: string], Note | null>

    'schedule:list': Call<[], ScheduledEntries>
    'schedule:upsert': Call<[target: ScheduleTarget, input: ScheduleInput], ScheduledEntry>
    'schedule:remove': Call<[target: ScheduleTarget], boolean>

    'boards:list': Call<[], Boards>
    'boards:get': Call<[id: string], Board | null>
    'boards:create': Call<[input?: BoardCreateInput], Board>
    'boards:update': Call<[patch: BoardPatch], Board>
    'boards:delete': Call<[id: string], boolean>

    'saved-searches:list': Call<[], SavedSearches>
    'saved-searches:create': Call<[name: string, query: string], SavedSearch>
    'saved-searches:rename': Call<[id: string, name: string], SavedSearch>
    'saved-searches:delete': Call<[id: string], boolean>

    'tags:list': Call<[], Tags>
    'tags:create': Call<[name: string], Tag>
    'tags:rename': Call<[oldName: string, nextName: string], Tag>
    'tags:delete': Call<[name: string], boolean>

    'storage:info': Call<[], StorageInfo>
    'storage:open-folder': Call<[], boolean>

    'window:minimize': Call<[], void>
    'window:toggle-maximize': Call<[], boolean>
    'window:close': Call<[], void>
    'window:is-maximized': Call<[], boolean>

    'app:soft-reset': Call<[], boolean>
    'app:hard-reset': Call<[], boolean>

    'updates:version': Call<[], string>
    'updates:check': Call<[force: boolean], UpdateCheckResult>
    'updates:download': Call<[], UpdateDownloadResult>
    'updates:install': Call<[], void>
    'updates:open-release': Call<[], void>
}

export type IpcChannel = keyof IpcCalls
export type IpcArgs<Channel extends IpcChannel> = IpcCalls[Channel]['args']
export type IpcResult<Channel extends IpcChannel> = IpcCalls[Channel]['result']

/** One-way messages from main to the renderer. */
export type IpcEvents = {
    'theme:changed': ThemeChange
    'window:maximized-changed': boolean
    'updates:progress': UpdateProgress
    'updates:install-state': UpdateInstallState
    'menu:new-note': void
    'menu:search': void
    'menu:save': void
    'menu:export': void
    'app:flush': string
}

export type IpcEvent = keyof IpcEvents
export type IpcEventPayload<Event extends IpcEvent> = IpcEvents[Event]
