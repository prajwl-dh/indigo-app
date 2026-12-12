// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Note, SavedSearches, StorageInfo } from '../../src/shared/model/note'
import { ToastProvider } from '../../src/renderer/src/state/toast'
import {
    useWorkspace,
    useWorkspaceActions,
    WorkspaceProvider
} from '../../src/renderer/src/state/workspace'

const makeNote = (overrides: Partial<Note> & Pick<Note, 'id'>): Note => ({
    title: '',
    body: '',
    lastModified: '2026-01-02T00:00:00.000Z',
    createdAt: '2026-01-01T00:00:00.000Z',
    isFavorite: false,
    isInTrash: false,
    tags: [],
    color: null,
    isPinned: false,
    ...overrides
})

const library: Note[] = [
    makeNote({ id: 'a', title: 'Alpha', tags: ['work'] }),
    makeNote({ id: 'b', title: 'Beta', isFavorite: true }),
    makeNote({ id: 'c', title: 'Gamma', isInTrash: true })
]

const storage: StorageInfo = {
    notesDirectory: '/tmp/indigo',
    noteCount: library.length,
    skippedFiles: [],
    tagsFile: 'ok',
    tagsBackup: null
}

const savedSearches: SavedSearches = [
    { id: 's1', name: 'Work', query: 'tag:work', createdAt: '2026-01-01T00:00:00.000Z' }
]

function installIndigo(): void {
    vi.stubGlobal('indigo', {
        notes: {
            list: vi.fn(async () => library),
            get: vi.fn(async (id: string) => library.find((note) => note.id === id) ?? null),
            delete: vi.fn(async () => true),
            update: vi.fn(async (patch: { id: string }) => library.find((n) => n.id === patch.id))
        },
        tags: { list: vi.fn(async () => []) },
        boards: { list: vi.fn(async () => []) },
        storage: { getInfo: vi.fn(async () => storage) },
        savedSearches: { list: vi.fn(async () => savedSearches) },
        schedule: { list: vi.fn(async () => []) },
        app: { onFlushRequest: vi.fn(() => () => {}) }
    })
}

function wrapper({ children }: { children: ReactNode }): ReactNode {
    return (
        <ToastProvider>
            <WorkspaceProvider onOpenSettings={() => {}}>{children}</WorkspaceProvider>
        </ToastProvider>
    )
}

type Probe = {
    workspace: ReturnType<typeof useWorkspace>
    actions: ReturnType<typeof useWorkspaceActions>
}

async function mount(): Promise<{ current: Probe }> {
    const hook = renderHook(() => ({ workspace: useWorkspace(), actions: useWorkspaceActions() }), {
        wrapper
    })
    await waitFor(() => expect(hook.result.current.workspace.loading).toBe(false))
    expect(hook.result.current.workspace.error).toBeNull()
    return hook.result
}

const ids = (notes: Note[]): string[] => notes.map((note) => note.id).sort()

afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
})

describe('workspace context', () => {
    it('filters the library by view, tag and search', async () => {
        installIndigo()
        const result = await mount()

        expect(ids(result.current.workspace.visibleNotes)).toEqual(['a', 'b'])

        await act(async () => {
            await result.current.workspace.setView('favorites')
        })
        expect(ids(result.current.workspace.visibleNotes)).toEqual(['b'])

        await act(async () => {
            await result.current.workspace.setActiveTag('work')
        })
        expect(result.current.workspace.view).toBe('all')
        expect(ids(result.current.workspace.visibleNotes)).toEqual(['a'])

        act(() => result.current.workspace.setSearch('alpha'))
        expect(ids(result.current.workspace.visibleNotes)).toEqual(['a'])

        // The view change resets the tag and the saved search, not the query.
        await act(async () => {
            await result.current.workspace.setView('trash')
        })
        expect(ids(result.current.workspace.visibleNotes)).toEqual([])

        act(() => result.current.workspace.setSearch(''))
        expect(ids(result.current.workspace.visibleNotes)).toEqual(['c'])
    })

    it('opens a trashed note by switching to the trash view', async () => {
        installIndigo()
        const result = await mount()

        await act(async () => {
            await result.current.workspace.openNote('c')
        })

        expect(result.current.workspace.view).toBe('trash')
        expect(result.current.workspace.activeNote?.id).toBe('c')
    })

    it('clears the search and saved search when a note opens', async () => {
        installIndigo()
        const result = await mount()

        await act(async () => {
            await result.current.workspace.applySavedSearch('s1')
        })
        expect(result.current.workspace.search).toBe('tag:work')
        expect(result.current.workspace.activeSavedSearchId).toBe('s1')

        await act(async () => {
            await result.current.workspace.openNote('a')
        })
        expect(result.current.workspace.search).toBe('')
        expect(result.current.workspace.activeSavedSearchId).toBeNull()
        expect(result.current.workspace.activeNote?.id).toBe('a')
    })

    it('toggles a tag and closes the open pages', async () => {
        installIndigo()
        const result = await mount()

        await act(async () => {
            await result.current.workspace.openNote('a')
        })
        await act(async () => {
            await result.current.workspace.setActiveTag('work')
        })
        expect(result.current.workspace.activeTag).toBe('work')
        expect(result.current.workspace.activeNote).toBeNull()
        expect(result.current.workspace.search).toBe('')

        await act(async () => {
            await result.current.workspace.setActiveTag('work')
        })
        expect(result.current.workspace.activeTag).toBeNull()
    })

    it('keeps the actions interface stable across library state changes', async () => {
        installIndigo()
        const result = await mount()

        const before = result.current.actions
        act(() => result.current.workspace.setSearch('x'))
        expect(result.current.actions).toBe(before)
    })
})
