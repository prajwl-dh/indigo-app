import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import {
    DEFAULT_COLUMN_TITLES,
    MAX_BOARD_TITLE_LENGTH,
    MAX_BOARD_COLUMNS,
    MAX_CARD_DESCRIPTION_LENGTH,
    MAX_CARD_LINKS,
    MAX_CARD_TITLE_LENGTH,
    MAX_CARDS_PER_COLUMN,
    MAX_COLUMN_TITLE_LENGTH,
    type Board,
    type BoardCard,
    type BoardCardLink,
    type BoardColumn,
    type BoardPatch,
    type Boards
} from '../../shared/model/board'

const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/

function now(): string {
    return new Date().toISOString()
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return !!value && typeof value === 'object' && !Array.isArray(value)
}

function cleanText(value: unknown, limit: number, fallback: string): string {
    if (typeof value !== 'string') return fallback
    const text = value.replace(/\s+/g, ' ').trim().slice(0, limit)
    return text || fallback
}

/** Descriptions keep their line breaks; only runs of blank lines are folded. */
function cleanDescription(value: unknown): string {
    if (typeof value !== 'string') return ''
    return value
        .replace(/\r\n?/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
        .slice(0, MAX_CARD_DESCRIPTION_LENGTH)
}

function parseLinks(raw: unknown, legacyNoteId: unknown): BoardCardLink[] {
    const links: BoardCardLink[] = []
    const seen = new Set<string>()

    const add = (link: BoardCardLink): void => {
        const key = link.kind === 'note' ? `note:${link.noteId}` : `card:${link.cardId}`
        if (seen.has(key) || links.length >= MAX_CARD_LINKS) return
        seen.add(key)
        links.push(link)
    }

    if (Array.isArray(raw)) {
        for (const entry of raw) {
            if (!isRecord(entry)) continue
            if (
                entry.kind === 'note' &&
                typeof entry.noteId === 'string' &&
                SAFE_ID.test(entry.noteId)
            ) {
                add({ kind: 'note', noteId: entry.noteId })
            } else if (
                entry.kind === 'card' &&
                typeof entry.cardId === 'string' &&
                SAFE_ID.test(entry.cardId)
            ) {
                add({ kind: 'card', cardId: entry.cardId })
            }
        }
    }

    // Boards written before cards could hold several links stored a single note id.
    if (links.length === 0 && typeof legacyNoteId === 'string' && SAFE_ID.test(legacyNoteId)) {
        add({ kind: 'note', noteId: legacyNoteId })
    }

    return links
}

function parseCard(raw: unknown): BoardCard | null {
    if (!isRecord(raw)) return null
    const id = typeof raw.id === 'string' && SAFE_ID.test(raw.id) ? raw.id : randomUUID()
    const createdAt =
        typeof raw.createdAt === 'string' && !Number.isNaN(Date.parse(raw.createdAt))
            ? raw.createdAt
            : now()
    return {
        id,
        title: cleanText(raw.title, MAX_CARD_TITLE_LENGTH, 'Untitled card'),
        description: cleanDescription(raw.description),
        links: parseLinks(raw.links, raw.noteId),
        createdAt
    }
}

function parseColumn(raw: unknown): BoardColumn | null {
    if (!isRecord(raw)) return null
    const id = typeof raw.id === 'string' && SAFE_ID.test(raw.id) ? raw.id : randomUUID()
    const cards = Array.isArray(raw.cards)
        ? raw.cards
              .map(parseCard)
              .filter((card): card is BoardCard => card !== null)
              .slice(0, MAX_CARDS_PER_COLUMN)
        : []
    return {
        id,
        title: cleanText(raw.title, MAX_COLUMN_TITLE_LENGTH, 'Column'),
        cards
    }
}

/** Card-to-card links only make sense while both cards exist on the board. */
function pruneCardLinks(columns: BoardColumn[]): BoardColumn[] {
    const cardIds = new Set(columns.flatMap((column) => column.cards.map((card) => card.id)))
    return columns.map((column) => ({
        ...column,
        cards: column.cards.map((card) => ({
            ...card,
            links: card.links.filter(
                (link) =>
                    link.kind !== 'card' || (link.cardId !== card.id && cardIds.has(link.cardId))
            )
        }))
    }))
}

function parseBoard(raw: unknown, fallbackId: string): Board | null {
    if (!isRecord(raw) || !SAFE_ID.test(fallbackId)) return null
    // A board must at least look like a board. Unrelated JSON in the folder is
    // left alone rather than being turned into an empty board.
    if (!Array.isArray(raw.columns)) return null

    const modified =
        typeof raw.lastModified === 'string' && !Number.isNaN(Date.parse(raw.lastModified))
            ? raw.lastModified
            : now()

    return {
        id: fallbackId,
        title: cleanText(raw.title, MAX_BOARD_TITLE_LENGTH, 'Untitled board'),
        columns: pruneCardLinks(
            raw.columns
                .map(parseColumn)
                .filter((column): column is BoardColumn => column !== null)
                .slice(0, MAX_BOARD_COLUMNS)
        ),
        createdAt:
            typeof raw.createdAt === 'string' && !Number.isNaN(Date.parse(raw.createdAt))
                ? raw.createdAt
                : modified,
        lastModified: modified
    }
}

/** Boards live beside notes as individual files, in their own folder. */
export class BoardsStore {
    private readonly directory: string
    private queue: Promise<unknown> = Promise.resolve()

    constructor(directory: string) {
        this.directory = directory
    }

    get directoryPath(): string {
        return this.directory
    }

    async init(): Promise<void> {
        await fs.mkdir(this.directory, { recursive: true })
    }

    private enqueue<Result>(task: () => Promise<Result>): Promise<Result> {
        const result = this.queue.then(task, task)
        this.queue = result.then(
            () => undefined,
            () => undefined
        )
        return result
    }

    private boardPath(id: string): string {
        if (!SAFE_ID.test(id)) throw new Error('That board identifier is not valid.')
        return path.join(this.directory, `${id}.json`)
    }

    private async syncDirectory(): Promise<void> {
        let handle: Awaited<ReturnType<typeof fs.open>> | null = null
        try {
            handle = await fs.open(this.directory, 'r')
            await handle.sync()
        } catch {
            // Not every platform allows a directory to be opened or synced.
        } finally {
            await handle?.close().catch(() => undefined)
        }
    }

    private async writeAtomic(filePath: string, contents: string): Promise<void> {
        const temporary = `${filePath}.${process.pid}.${Date.now()}.tmp`
        let handle: Awaited<ReturnType<typeof fs.open>> | null = null
        try {
            handle = await fs.open(temporary, 'w', 0o600)
            await handle.writeFile(contents, 'utf8')
            await handle.sync()
            await handle.close()
            handle = null

            await fs.rename(temporary, filePath)
            await this.syncDirectory()
        } catch (error) {
            if (handle) await handle.close().catch(() => undefined)
            await fs.rm(temporary, { force: true }).catch(() => undefined)
            throw error
        }
    }

    private async writeBoard(board: Board): Promise<void> {
        await this.writeAtomic(this.boardPath(board.id), `${JSON.stringify(board, null, 2)}\n`)
    }

    private async readBoardUnsafe(id: string): Promise<Board | null> {
        try {
            const contents = await fs.readFile(this.boardPath(id), 'utf8')
            return parseBoard(JSON.parse(contents) as unknown, id)
        } catch (error) {
            const code = (error as NodeJS.ErrnoException).code
            if (code === 'ENOENT') return null
            console.warn(`[boards] Could not read board ${id}`, error)
            return null
        }
    }

    private async scanUnsafe(): Promise<Boards> {
        const entries = await fs.readdir(this.directory, { withFileTypes: true })
        const boards: Boards = []

        for (const entry of entries) {
            if (!entry.isFile() || !entry.name.endsWith('.json')) continue
            const id = entry.name.slice(0, -'.json'.length)
            if (!SAFE_ID.test(id)) continue

            try {
                const contents = await fs.readFile(path.join(this.directory, entry.name), 'utf8')
                const board = parseBoard(JSON.parse(contents) as unknown, id)
                if (board) boards.push(board)
            } catch (error) {
                console.warn(`[boards] Skipped unreadable board ${entry.name}`, error)
            }
        }

        return boards.sort((a, b) => {
            const left = new Date(a.lastModified).getTime()
            const right = new Date(b.lastModified).getTime()
            return right - left
        })
    }

    listBoards(): Promise<Boards> {
        return this.enqueue(() => this.scanUnsafe())
    }

    getBoard(id: string): Promise<Board | null> {
        return this.enqueue(() => this.readBoardUnsafe(id))
    }

    createBoard(input?: { title?: string; columns?: string[] }): Promise<Board> {
        return this.enqueue(async () => {
            const timestamp = now()
            const titles = input?.columns ?? [...DEFAULT_COLUMN_TITLES]
            const board: Board = {
                id: randomUUID(),
                title: cleanText(input?.title, MAX_BOARD_TITLE_LENGTH, 'Untitled board'),
                columns: titles.slice(0, MAX_BOARD_COLUMNS).map((title) => ({
                    id: randomUUID(),
                    title: cleanText(title, MAX_COLUMN_TITLE_LENGTH, 'Column'),
                    cards: []
                })),
                createdAt: timestamp,
                lastModified: timestamp
            }

            await this.writeBoard(board)
            return board
        })
    }

    updateBoard(patch: BoardPatch): Promise<Board> {
        return this.enqueue(async () => {
            const current = await this.readBoardUnsafe(patch.id)
            if (!current) throw new Error('This board no longer exists on disk.')

            const next: Board = { ...current }

            if (typeof patch.title === 'string') {
                next.title = cleanText(patch.title, MAX_BOARD_TITLE_LENGTH, 'Untitled board')
            }

            if (patch.columns !== undefined) {
                if (!Array.isArray(patch.columns)) throw new Error('Columns must be a list.')
                const columns = patch.columns.slice(0, MAX_BOARD_COLUMNS).map((column) => {
                    const parsed = parseColumn(column)
                    if (!parsed) throw new Error('A column is not valid.')
                    return parsed
                })
                next.columns = pruneCardLinks(columns)
            }

            const changed =
                next.title !== current.title ||
                JSON.stringify(next.columns) !== JSON.stringify(current.columns)

            if (changed) next.lastModified = now()
            await this.writeBoard(next)
            return next
        })
    }

    deleteBoard(id: string): Promise<boolean> {
        return this.enqueue(async () => {
            await fs.rm(this.boardPath(id), { force: true })
            return true
        })
    }

    /** Hard reset removes only files Indigo recognises as boards. */
    reset(): Promise<void> {
        return this.enqueue(async () => {
            const boards = await this.scanUnsafe()
            for (const board of boards) {
                await fs.rm(this.boardPath(board.id), { force: true })
            }
        })
    }
}
