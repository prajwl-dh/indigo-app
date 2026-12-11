import { describe, expect, it } from 'vitest'
import type { BoardCard, BoardColumn } from '../../src/shared/model/board'
import {
    insertCard,
    insertColumn,
    moveCard,
    moveColumn,
    removeCard,
    removeColumn,
    renameColumn,
    updateCard
} from '../../src/shared/util/boardOps'

const card = (id: string, title = id): BoardCard => ({
    id,
    title,
    description: '',
    links: [],
    createdAt: '2026-01-01T00:00:00.000Z'
})

const columns = (): BoardColumn[] => [
    { id: 'todo', title: 'To do', cards: [card('a'), card('b')] },
    { id: 'doing', title: 'Doing', cards: [card('c')] },
    { id: 'done', title: 'Done', cards: [] }
]

describe('column operations', () => {
    it('inserts, renames and removes without touching the input', () => {
        const before = columns()
        const column: BoardColumn = { id: 'later', title: 'Later', cards: [] }

        const inserted = insertColumn(before, column)
        expect(inserted.map((entry) => entry.id)).toEqual(['todo', 'doing', 'done', 'later'])
        expect(before).toHaveLength(3)

        const renamed = renameColumn(inserted, 'doing', 'In progress')
        expect(renamed.find((entry) => entry.id === 'doing')?.title).toBe('In progress')

        const removed = removeColumn(renamed, 'todo')
        expect(removed.map((entry) => entry.id)).toEqual(['doing', 'done', 'later'])
    })

    it('moves a column and clamps the target index', () => {
        const moved = moveColumn(columns(), 'done', 0)
        expect(moved.map((entry) => entry.id)).toEqual(['done', 'todo', 'doing'])

        const clamped = moveColumn(columns(), 'todo', 99)
        expect(clamped.map((entry) => entry.id)).toEqual(['doing', 'done', 'todo'])

        const missing = columns()
        expect(moveColumn(missing, 'nope', 0)).toBe(missing)
    })
})

describe('card operations', () => {
    it('inserts and patches a card in its column', () => {
        const inserted = insertCard(columns(), 'done', card('d'))
        expect(
            inserted.find((entry) => entry.id === 'done')?.cards.map((entry) => entry.id)
        ).toEqual(['d'])

        const patched = updateCard(inserted, 'done', 'd', { title: 'Renamed' })
        expect(patched.find((entry) => entry.id === 'done')?.cards[0].title).toBe('Renamed')
    })

    it('removes only the named card', () => {
        const removed = removeCard(columns(), 'todo', 'a')
        expect(
            removed.find((entry) => entry.id === 'todo')?.cards.map((entry) => entry.id)
        ).toEqual(['b'])
    })

    it('moves a card across columns at the requested index', () => {
        const moved = moveCard(columns(), 'a', 'done', 0)
        expect(moved.find((entry) => entry.id === 'todo')?.cards.map((entry) => entry.id)).toEqual([
            'b'
        ])
        expect(moved.find((entry) => entry.id === 'done')?.cards.map((entry) => entry.id)).toEqual([
            'a'
        ])
    })

    it('reorders within one column', () => {
        const moved = moveCard(columns(), 'a', 'todo', 1)
        expect(moved.find((entry) => entry.id === 'todo')?.cards.map((entry) => entry.id)).toEqual([
            'b',
            'a'
        ])
    })

    it('returns the input when the card or target column is missing', () => {
        const before = columns()
        expect(moveCard(before, 'nope', 'done', 0)).toBe(before)
        expect(moveCard(before, 'a', 'nope', 0)).toBe(before)
    })
})
