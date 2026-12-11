import type { NotesView } from '../../../shared/model/note'
import { sameTag } from '../../../shared/util/tags'

/**
 * What the window is showing: the library view, the filters, and the open page.
 * Every transition lives in one table so “what is the app showing?” can be
 * answered by the state alone instead of by tracing a dozen callbacks.
 */
export type NavigationState = {
    view: NotesView
    activeTag: string | null
    search: string
    activeSavedSearchId: string | null
    activeBoardId: string | null
    activeNoteId: string | null
}

export const initialNavigation: NavigationState = {
    view: 'all',
    activeTag: null,
    search: '',
    activeSavedSearchId: null,
    activeBoardId: null,
    activeNoteId: null
}

export type NavigationAction =
    | { type: 'note-opened'; noteId: string; inTrash: boolean }
    | { type: 'note-closed' }
    | { type: 'board-opened'; boardId: string }
    | { type: 'board-closed' }
    | { type: 'view-changed'; view: NotesView; activeNoteStillVisible: boolean }
    | { type: 'tag-chosen'; tag: string | null }
    | { type: 'search-changed'; value: string }
    | { type: 'search-cleared' }
    | { type: 'saved-search-applied'; id: string; query: string }
    | { type: 'saved-search-created'; id: string; query: string }
    | { type: 'saved-search-removed'; id: string }
    | { type: 'note-created'; noteId: string; fromTrash: boolean }
    | { type: 'note-duplicated'; noteId: string }
    | { type: 'note-restored'; noteId: string }
    | { type: 'notes-restored' }
    | { type: 'board-created'; boardId: string }
    | { type: 'note-removed'; noteId: string }
    | { type: 'board-removed'; boardId: string }
    | { type: 'tag-renamed'; from: string; to: string }
    | { type: 'tag-deleted'; name: string }

export function navigationReducer(
    state: NavigationState,
    action: NavigationAction
): NavigationState {
    switch (action.type) {
        case 'note-opened': {
            // Opening a trashed note from anywhere switches the library to the
            // trash view, dropping a tag filter that would hide it.
            const toTrash = action.inTrash && state.view !== 'trash'
            return {
                ...state,
                view: toTrash ? 'trash' : state.view,
                activeTag: toTrash ? null : state.activeTag,
                search: '',
                activeSavedSearchId: null,
                activeBoardId: null,
                activeNoteId: action.noteId
            }
        }

        case 'note-closed':
            return { ...state, activeNoteId: null }

        case 'board-opened':
            return { ...state, activeNoteId: null, activeBoardId: action.boardId }

        case 'board-closed':
            return { ...state, activeBoardId: null }

        case 'view-changed':
            return {
                ...state,
                view: action.view,
                activeTag: null,
                activeSavedSearchId: null,
                activeBoardId: null,
                activeNoteId: action.activeNoteStillVisible ? state.activeNoteId : null
            }

        case 'tag-chosen': {
            const activeTag =
                action.tag === null
                    ? null
                    : state.activeTag && sameTag(state.activeTag, action.tag)
                      ? null
                      : action.tag
            return {
                ...state,
                activeTag,
                activeNoteId: null,
                activeBoardId: null,
                search: '',
                activeSavedSearchId: null,
                view: 'all'
            }
        }

        case 'search-changed':
            return { ...state, search: action.value, activeSavedSearchId: null }

        case 'search-cleared':
            return { ...state, search: '', activeSavedSearchId: null }

        case 'saved-search-applied':
            return {
                ...state,
                view: 'all',
                activeTag: null,
                activeBoardId: null,
                search: action.query,
                activeSavedSearchId: action.id
            }

        case 'saved-search-created':
            return {
                ...state,
                view: 'all',
                activeTag: null,
                search: action.query,
                activeSavedSearchId: action.id
            }

        case 'saved-search-removed':
            return state.activeSavedSearchId === action.id
                ? { ...state, activeSavedSearchId: null }
                : state

        case 'note-created':
            return {
                ...state,
                view: action.fromTrash ? 'all' : state.view,
                search: '',
                activeSavedSearchId: null,
                activeBoardId: null,
                activeNoteId: action.noteId
            }

        case 'note-duplicated':
            return {
                ...state,
                view: 'all',
                activeTag: null,
                search: '',
                activeSavedSearchId: null,
                activeNoteId: action.noteId
            }

        case 'note-restored':
            return {
                ...state,
                view: 'all',
                activeTag: null,
                search: '',
                activeSavedSearchId: null,
                activeNoteId: action.noteId
            }

        case 'notes-restored':
            return { ...state, view: 'all', activeTag: null, activeSavedSearchId: null }

        case 'board-created':
            return {
                ...state,
                view: 'all',
                activeTag: null,
                search: '',
                activeSavedSearchId: null,
                activeBoardId: action.boardId,
                activeNoteId: null
            }

        case 'note-removed':
            return state.activeNoteId === action.noteId ? { ...state, activeNoteId: null } : state

        case 'board-removed':
            return state.activeBoardId === action.boardId
                ? { ...state, activeBoardId: null }
                : state

        case 'tag-renamed':
            return state.activeTag && sameTag(state.activeTag, action.from)
                ? { ...state, activeTag: action.to }
                : state

        case 'tag-deleted':
            return state.activeTag && sameTag(state.activeTag, action.name)
                ? { ...state, activeTag: null }
                : state
    }
}
