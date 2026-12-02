import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { access, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { BoardsStore } from '../../src/main/storage/boardsStore'
import { MAX_BOARD_COLUMNS, MAX_CARDS_PER_COLUMN, type Board } from '../../src/shared/model/board'

let directory: string
let store: BoardsStore

beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'indigo-boards-'))
    store = new BoardsStore(directory)
    await store.init()
})

afterEach(async () => {
    await rm(directory, { recursive: true, force: true })
})

async function exists(name: string): Promise<boolean> {
    try {
        await access(join(directory, name))
        return true
    } catch {
        return false
    }
}

async function readBoardFile(id: string): Promise<Record<string, unknown>> {
    return JSON.parse(await readFile(join(directory, `${id}.json`), 'utf8')) as Record<
        string,
        unknown
    >
}

describe('BoardsStore', () => {
    it('creates a board with the default columns as one JSON file', async () => {
        const board = await store.createBoard()

        expect(board.title).toBe('Untitled board')
        expect(board.columns.map((column) => column.title)).toEqual([
            'To do',
            'In progress',
            'Done'
        ])
        expect(await exists(`${board.id}.json`)).toBe(true)
        expect(await readBoardFile(board.id)).toMatchObject({ id: board.id })
        expect((await readdir(directory)).some((name) => name.endsWith('.tmp'))).toBe(false)
    })

    it('lists boards newest first and survives a fresh store', async () => {
        const first = await store.createBoard({ title: 'First' })
        const second = await store.createBoard({ title: 'Second' })

        await writeFile(
            join(directory, `${second.id}.json`),
            JSON.stringify({ ...second, lastModified: '2020-01-01T00:00:00.000Z' })
        )

        const reloaded = new BoardsStore(directory)
        const boards = await reloaded.listBoards()
        expect(boards.map((board) => board.title)).toEqual(['First', 'Second'])

        await store.deleteBoard(first.id)
        expect((await store.listBoards()).map((board) => board.id)).toEqual([second.id])
    })

    it('applies column and card patches without touching timestamps for no-ops', async () => {
        const board = await store.createBoard()
        const columnId = board.columns[0].id
        const card = {
            id: 'card-1',
            title: 'Write the brief',
            description: 'Cover the launch, then the follow-up.',
            links: [{ kind: 'note' as const, noteId: 'note-1' }],
            createdAt: '2026-01-01T00:00:00.000Z'
        }

        const withCard = await store.updateBoard({
            id: board.id,
            columns: [{ id: columnId, title: 'To do', cards: [card] }]
        })
        expect(withCard.columns[0].cards).toEqual([card])
        expect(withCard.lastModified).not.toBe(board.lastModified)

        const unchanged = await store.updateBoard({
            id: board.id,
            columns: [{ id: columnId, title: 'To do', cards: [card] }]
        })
        expect(unchanged.lastModified).toBe(withCard.lastModified)
    })

    it('keeps descriptions and links, migrates a legacy note id, and drops dangling cards', async () => {
        await writeFile(
            join(directory, 'legacy.json'),
            JSON.stringify({
                title: 'Legacy',
                columns: [
                    {
                        id: 'col',
                        title: 'To do',
                        cards: [
                            { id: 'old-card', title: 'Old', noteId: 'note-1' },
                            {
                                id: 'new-card',
                                title: 'New',
                                description: 'Line one\r\nLine two\r\n\r\n\r\nAfter the gap',
                                links: [
                                    { kind: 'note', noteId: 'note-1' },
                                    { kind: 'card', cardId: 'old-card' },
                                    { kind: 'card', cardId: 'gone-card' },
                                    { kind: 'card', cardId: 'new-card' }
                                ]
                            }
                        ]
                    }
                ]
            })
        )

        const board = (await store.getBoard('legacy')) as Board
        const [oldCard, newCard] = board.columns[0].cards
        expect(oldCard.description).toBe('')
        expect(oldCard.links).toEqual([{ kind: 'note', noteId: 'note-1' }])
        expect(newCard.description).toBe('Line one\nLine two\n\nAfter the gap')
        expect(newCard.links).toEqual([
            { kind: 'note', noteId: 'note-1' },
            { kind: 'card', cardId: 'old-card' }
        ])
    })

    it('treats the filename as identity and ignores unrelated JSON', async () => {
        await writeFile(
            join(directory, 'board-a.json'),
            JSON.stringify({
                id: 'different-id',
                title: 'From disk',
                columns: [],
                createdAt: '2026-01-01T00:00:00.000Z',
                lastModified: '2026-01-01T00:00:00.000Z'
            })
        )
        await writeFile(join(directory, 'not-a-board.json'), JSON.stringify({ hello: 'world' }))

        const boards = await store.listBoards()
        expect(boards).toHaveLength(1)
        expect(boards[0].id).toBe('board-a')
    })

    it('caps columns and cards so a malformed file cannot explode the view', async () => {
        await writeFile(
            join(directory, 'oversized.json'),
            JSON.stringify({
                title: 'Oversized',
                columns: Array.from({ length: MAX_BOARD_COLUMNS + 4 }, (_, index) => ({
                    id: `column-${index}`,
                    title: `Column ${index}`,
                    cards: Array.from({ length: MAX_CARDS_PER_COLUMN + 3 }, (_, cardIndex) => ({
                        id: `card-${index}-${cardIndex}`,
                        title: `Card ${cardIndex}`
                    }))
                }))
            })
        )

        const board = await store.getBoard('oversized')
        const parsed = board as Board
        expect(parsed.columns).toHaveLength(MAX_BOARD_COLUMNS)
        expect(parsed.columns[0].cards).toHaveLength(MAX_CARDS_PER_COLUMN)
    })

    it('hard reset removes only files Indigo recognises as boards', async () => {
        const board = await store.createBoard()
        await writeFile(join(directory, 'keep-me.json'), JSON.stringify({ other: true }))

        await store.reset()

        expect(await exists(`${board.id}.json`)).toBe(false)
        expect(await exists('keep-me.json')).toBe(true)
        expect(await store.listBoards()).toEqual([])
    })
})
