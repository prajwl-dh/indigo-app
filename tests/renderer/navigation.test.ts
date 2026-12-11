import { describe, expect, it } from 'vitest'
import {
    initialNavigation,
    navigationReducer,
    type NavigationAction,
    type NavigationState
} from '../../src/renderer/src/state/navigation'

const run = (...actions: NavigationAction[]): NavigationState =>
    actions.reduce(navigationReducer, initialNavigation)

const opened = run(
    { type: 'search-changed', value: 'draft' },
    { type: 'saved-search-created', id: 's1', query: 'draft' },
    { type: 'note-opened', noteId: 'note-1', inTrash: false }
)

describe('opening pages', () => {
    it('clears filters but keeps the tag when a note opens', () => {
        expect(opened).toMatchObject({
            search: '',
            activeSavedSearchId: null,
            activeBoardId: null,
            activeNoteId: 'note-1'
        })
    })

    it('switches to trash for a trashed note and drops the tag', () => {
        const state = run(
            { type: 'tag-chosen', tag: 'work' },
            { type: 'note-opened', noteId: 'note-1', inTrash: true }
        )
        expect(state.view).toBe('trash')
        expect(state.activeTag).toBeNull()
    })

    it('keeps the tag when trash is already the view', () => {
        const state = navigationReducer(
            { ...initialNavigation, view: 'trash', activeTag: 'work' },
            { type: 'note-opened', noteId: 'note-1', inTrash: true }
        )
        expect(state.view).toBe('trash')
        expect(state.activeTag).toBe('work')
    })

    it('closes the note when a board opens and the board when it closes', () => {
        const state = run(
            { type: 'note-opened', noteId: 'note-1', inTrash: false },
            { type: 'board-opened', boardId: 'board-1' }
        )
        expect(state.activeNoteId).toBeNull()
        expect(state.activeBoardId).toBe('board-1')
        expect(navigationReducer(state, { type: 'board-closed' }).activeBoardId).toBeNull()
    })
})

describe('filters', () => {
    it('changes view, clears the tag and closes a note that no longer matches', () => {
        const state = run(
            { type: 'tag-chosen', tag: 'work' },
            { type: 'note-opened', noteId: 'note-1', inTrash: false },
            { type: 'view-changed', view: 'favorites', activeNoteStillVisible: false }
        )
        expect(state).toMatchObject({
            view: 'favorites',
            activeTag: null,
            activeSavedSearchId: null,
            activeBoardId: null,
            activeNoteId: null
        })
    })

    it('keeps a note that is still visible', () => {
        const state = run(
            { type: 'note-opened', noteId: 'note-1', inTrash: false },
            { type: 'view-changed', view: 'all', activeNoteStillVisible: true }
        )
        expect(state.activeNoteId).toBe('note-1')
    })

    it('toggles the same tag off and forces the all view', () => {
        const on = run({ type: 'tag-chosen', tag: 'work' })
        expect(on.activeTag).toBe('work')
        expect(on.view).toBe('all')

        const off = navigationReducer(on, { type: 'tag-chosen', tag: 'work' })
        expect(off.activeTag).toBeNull()

        const cleared = navigationReducer(on, { type: 'tag-chosen', tag: null })
        expect(cleared.activeTag).toBeNull()
    })

    it('clears a saved search when the query changes or is cleared', () => {
        const applied = run({ type: 'saved-search-applied', id: 's1', query: 'tag:work' })
        expect(applied.activeSavedSearchId).toBe('s1')

        expect(navigationReducer(applied, { type: 'search-changed', value: 'x' })).toMatchObject({
            search: 'x',
            activeSavedSearchId: null
        })
        expect(navigationReducer(applied, { type: 'search-cleared' })).toMatchObject({
            search: '',
            activeSavedSearchId: null
        })
    })

    it('keeps a board open when a saved search is created', () => {
        const state = run(
            { type: 'board-opened', boardId: 'board-1' },
            { type: 'saved-search-created', id: 's1', query: 'x' }
        )
        expect(state.activeBoardId).toBe('board-1')
        expect(state.activeSavedSearchId).toBe('s1')
    })
})

describe('library changes', () => {
    it('opens a created note and leaves trash behind', () => {
        const state = run(
            { type: 'view-changed', view: 'trash', activeNoteStillVisible: true },
            { type: 'note-created', noteId: 'note-2', fromTrash: true }
        )
        expect(state.view).toBe('all')
        expect(state.activeNoteId).toBe('note-2')
        expect(state.activeBoardId).toBeNull()
    })

    it('clears the open note and board only when they are the removed ones', () => {
        const state = run(
            { type: 'note-opened', noteId: 'note-1', inTrash: false },
            { type: 'board-opened', boardId: 'board-1' }
        )
        expect(navigationReducer(state, { type: 'note-removed', noteId: 'other' })).toBe(state)
        expect(navigationReducer(state, { type: 'board-removed', boardId: 'other' })).toBe(state)
        expect(
            navigationReducer(state, { type: 'note-removed', noteId: 'note-1' }).activeNoteId
        ).toBeNull()
        expect(
            navigationReducer(state, { type: 'board-removed', boardId: 'board-1' }).activeBoardId
        ).toBeNull()
    })

    it('follows tag renames and deletions', () => {
        const state = run({ type: 'tag-chosen', tag: 'work' })
        expect(
            navigationReducer(state, { type: 'tag-renamed', from: 'work', to: 'job' }).activeTag
        ).toBe('job')
        expect(navigationReducer(state, { type: 'tag-deleted', name: 'work' }).activeTag).toBeNull()
    })
})
