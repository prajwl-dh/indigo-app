import type { BoardCard, BoardColumn } from '../model/board'

/**
 * Pure column and card transformations for a board. The renderer applies
 * these to the latest board snapshot and the board store re-parses the result,
 * so link pruning and limits stay owned by the store.
 */

export function insertColumn(columns: BoardColumn[], column: BoardColumn): BoardColumn[] {
    return [...columns, column]
}

export function renameColumn(
    columns: BoardColumn[],
    columnId: string,
    title: string
): BoardColumn[] {
    return columns.map((column) => (column.id === columnId ? { ...column, title } : column))
}

export function removeColumn(columns: BoardColumn[], columnId: string): BoardColumn[] {
    return columns.filter((column) => column.id !== columnId)
}

export function moveColumn(
    columns: BoardColumn[],
    columnId: string,
    toIndex: number
): BoardColumn[] {
    const from = columns.findIndex((column) => column.id === columnId)
    if (from === -1) return columns

    const next = [...columns]
    const [column] = next.splice(from, 1)
    next.splice(Math.max(0, Math.min(toIndex, next.length)), 0, column)
    return next
}

export function insertCard(
    columns: BoardColumn[],
    columnId: string,
    card: BoardCard
): BoardColumn[] {
    return columns.map((column) =>
        column.id === columnId ? { ...column, cards: [...column.cards, card] } : column
    )
}

export function updateCard(
    columns: BoardColumn[],
    columnId: string,
    cardId: string,
    patch: Partial<Pick<BoardCard, 'title' | 'description' | 'links'>>
): BoardColumn[] {
    return columns.map((column) =>
        column.id === columnId
            ? {
                  ...column,
                  cards: column.cards.map((card) =>
                      card.id === cardId ? { ...card, ...patch } : card
                  )
              }
            : column
    )
}

export function removeCard(
    columns: BoardColumn[],
    columnId: string,
    cardId: string
): BoardColumn[] {
    return columns.map((column) =>
        column.id === columnId
            ? { ...column, cards: column.cards.filter((card) => card.id !== cardId) }
            : column
    )
}

/** Moves a card to another column and position. Returns the input when it cannot move. */
export function moveCard(
    columns: BoardColumn[],
    cardId: string,
    toColumnId: string,
    toIndex: number
): BoardColumn[] {
    const next = columns.map((column) => ({ ...column, cards: [...column.cards] }))

    let moved: BoardCard | undefined
    for (const column of next) {
        const index = column.cards.findIndex((card) => card.id === cardId)
        if (index !== -1) {
            moved = column.cards.splice(index, 1)[0]
            break
        }
    }
    if (!moved) return columns

    const target = next.find((column) => column.id === toColumnId)
    if (!target) return columns

    target.cards.splice(Math.max(0, Math.min(toIndex, target.cards.length)), 0, moved)
    return next
}
