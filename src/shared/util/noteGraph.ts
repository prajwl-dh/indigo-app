import type { Board } from '../model/board'
import { boardTitle, cardNoteIds } from '../model/board'
import type { Note } from '../model/note'
import { extractBoardLinkIds, extractNoteLinkIds } from './noteLinks'

/**
 * The graph is derived from the saved documents on every read. Links are
 * ordinary note and board links, so the graph can never drift away from the
 * editor's content. Boards are nodes in the same graph: notes link to boards,
 * and a card can point back at a note.
 */
export type NoteGraphNode = {
    id: string
    title: string
    kind: 'note' | 'board'
    /** Pages that point at this one. */
    incoming: string[]
    /** Pages this one points at. */
    outgoing: string[]
    /** Unique pages on either side of a link. */
    degree: number
}

export type NoteGraphEdge = {
    source: string
    target: string
}

export type NoteGraph = {
    nodes: NoteGraphNode[]
    edges: NoteGraphEdge[]
    /** True when the workspace is larger than the requested node limit. */
    truncated: boolean
}

type NoteGraphOptions = {
    /** The page at the centre of a local graph. */
    focusId?: string
    /** "local" is the focus page and its direct neighbours; "all" is the workspace. */
    scope?: 'local' | 'all'
    /** A ceiling for very large libraries. */
    limit?: number
    /** Boards join the graph as their own kind of node. */
    boards?: Board[]
}

type Page = { id: string; title: string; kind: 'note' | 'board'; modified: string; body: string }

function titleOf(note: Note): string {
    return note.title.trim() || 'Untitled note'
}

function modifiedAt(value: string): number {
    const time = new Date(value).getTime()
    return Number.isFinite(time) ? time : 0
}

function toPage(note: Note): Page {
    return {
        id: note.id,
        title: titleOf(note),
        kind: 'note',
        modified: note.lastModified,
        body: note.body
    }
}

function boardPage(board: Board): Page {
    const noteIds = board.columns.flatMap((column) =>
        column.cards.flatMap((card) => cardNoteIds(card))
    )
    return {
        id: board.id,
        title: boardTitle(board),
        kind: 'board',
        modified: board.lastModified,
        // Card links are folded in below; the body is only used for note links.
        body: JSON.stringify(noteIds)
    }
}

/**
 * Builds the directed graph for the editor's graph view.
 *
 * Local scope keeps the focus page, every page it links to, every page that
 * links to it, and the links between those neighbours. All scope keeps the
 * whole active workspace (newest pages first when a limit applies).
 */
export function buildNoteGraph(notes: Note[], options: NoteGraphOptions = {}): NoteGraph {
    const scope = options.scope ?? 'local'
    const limit = Math.max(1, options.limit ?? 160)
    const activeNotes = notes.filter((note) => !note.isInTrash)
    const boards = options.boards ?? []
    const pages: Page[] = [...activeNotes.map(toPage), ...boards.map(boardPage)]
    const byId = new Map(pages.map((page) => [page.id, page]))

    const outgoing = new Map<string, string[]>()
    for (const page of pages) {
        const linked =
            page.kind === 'board'
                ? (JSON.parse(page.body) as string[])
                : [...extractNoteLinkIds(page.body), ...extractBoardLinkIds(page.body)]
        outgoing.set(
            page.id,
            Array.from(
                new Set(linked.filter((targetId) => targetId !== page.id && byId.has(targetId)))
            )
        )
    }

    const incoming = new Map<string, string[]>()
    for (const [source, targets] of outgoing) {
        for (const target of targets) {
            const list = incoming.get(target)
            if (list) {
                list.push(source)
            } else {
                incoming.set(target, [source])
            }
        }
    }

    const allEdges: NoteGraphEdge[] = []
    for (const [source, targets] of outgoing) {
        for (const target of targets) allEdges.push({ source, target })
    }

    const makeNode = (page: Page): NoteGraphNode => {
        const outgoingIds = outgoing.get(page.id) ?? []
        const incomingIds = incoming.get(page.id) ?? []
        return {
            id: page.id,
            title: page.title,
            kind: page.kind,
            incoming: incomingIds,
            outgoing: outgoingIds,
            degree: new Set([...incomingIds, ...outgoingIds]).size
        }
    }

    if (scope === 'local') {
        const focus = options.focusId ? byId.get(options.focusId) : undefined
        if (!focus) return { nodes: [], edges: [], truncated: false }

        const ids = new Set<string>([focus.id])
        for (const id of outgoing.get(focus.id) ?? []) ids.add(id)
        for (const id of incoming.get(focus.id) ?? []) ids.add(id)

        const nodes = Array.from(ids, (id) => byId.get(id))
            .filter((page): page is Page => page !== undefined)
            .map(makeNode)
            .sort((a, b) => {
                if (a.id === focus.id) return -1
                if (b.id === focus.id) return 1
                return a.title.localeCompare(b.title)
            })

        const edges = allEdges.filter((edge) => ids.has(edge.source) && ids.has(edge.target))
        return { nodes, edges, truncated: false }
    }

    let selected = pages
    let truncated = false

    if (pages.length > limit) {
        truncated = true
        const keep = new Set(
            [...pages]
                .sort((a, b) => modifiedAt(b.modified) - modifiedAt(a.modified))
                .slice(0, limit)
                .map((page) => page.id)
        )
        if (options.focusId && byId.has(options.focusId) && !keep.has(options.focusId)) {
            // The focus page is always visible, even when it is older than the
            // rest of the ceiling. It replaces the least recent kept page so
            // the limit stays a limit.
            if (keep.size >= limit) {
                const last = Array.from(keep).at(-1)
                if (last) keep.delete(last)
            }
            keep.add(options.focusId)
        }
        selected = pages.filter((page) => keep.has(page.id))
    }

    const ids = new Set(selected.map((page) => page.id))
    const nodes = selected.map(makeNode).sort((a, b) => {
        if (a.id === options.focusId) return -1
        if (b.id === options.focusId) return 1
        return a.title.localeCompare(b.title)
    })
    const edges = allEdges.filter((edge) => ids.has(edge.source) && ids.has(edge.target))

    return { nodes, edges, truncated }
}
