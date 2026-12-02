/**
 * Boards are the second kind of page in Indigo. Like notes, each board is a
 * plain JSON file of its own; unlike notes, its body is structured columns and
 * cards rather than a BlockNote document.
 */

/**
 * A card can point at a note or at another card on the same board. Links are
 * stored as ids so the target keeps its own title.
 */
export type BoardCardLink = { kind: 'note'; noteId: string } | { kind: 'card'; cardId: string }

export type BoardCard = {
    id: string
    title: string
    /** Free text, longer than the title and shown clamped on the board. */
    description: string
    links: BoardCardLink[]
    createdAt: string
}

export type BoardColumn = {
    id: string
    title: string
    cards: BoardCard[]
}

export type Board = {
    id: string
    title: string
    columns: BoardColumn[]
    createdAt: string
    lastModified: string
}

export type Boards = Board[]

export type BoardPatch = Partial<Omit<Board, 'id' | 'createdAt'>> & { id: string }

/** A new board starts with the three columns nearly every queue needs. */
export const DEFAULT_COLUMN_TITLES = ['To do', 'In progress', 'Done'] as const

export const MAX_BOARD_COLUMNS = 12
export const MAX_CARDS_PER_COLUMN = 80
export const MAX_BOARD_TITLE_LENGTH = 120
export const MAX_COLUMN_TITLE_LENGTH = 80
export const MAX_CARD_TITLE_LENGTH = 400
export const MAX_CARD_DESCRIPTION_LENGTH = 6000
export const MAX_CARD_LINKS = 20

export function boardTitle(board: Board): string {
    return board.title.trim() || 'Untitled board'
}

export function boardCardCount(board: Board): number {
    return board.columns.reduce((total, column) => total + column.cards.length, 0)
}

/** The notes a card points at, in the order they were linked. */
export function cardNoteIds(card: BoardCard): string[] {
    return card.links.flatMap((link) => (link.kind === 'note' ? [link.noteId] : []))
}

/** The other cards a card points at, in the order they were linked. */
export function cardLinkedCardIds(card: BoardCard): string[] {
    return card.links.flatMap((link) => (link.kind === 'card' ? [link.cardId] : []))
}

/** Finds a card and the column that holds it. */
export function findCard(
    board: Board,
    cardId: string
): { column: BoardColumn; card: BoardCard } | null {
    for (const column of board.columns) {
        const card = column.cards.find((entry) => entry.id === cardId)
        if (card) return { column, card }
    }
    return null
}
