/**
 * Wiki links are ordinary BlockNote links with an Indigo-owned scheme. Keeping
 * the destination in the href means the link survives a round trip through the
 * block document without adding a second kind of content to the schema.
 *
 * Boards use the same mechanism as notes, so a board link behaves exactly like
 * a note link in the editor, in backlinks and in exports.
 */

import { inlineText, parseBlocks } from './noteDocument'

export const NOTE_LINK_PREFIX = 'indigo:note/'
export const BOARD_LINK_PREFIX = 'indigo:board/'

type UnknownRecord = Record<string, unknown>

export function noteHref(noteId: string): string {
    return `${NOTE_LINK_PREFIX}${encodeURIComponent(noteId)}`
}

export function boardHref(boardId: string): string {
    return `${BOARD_LINK_PREFIX}${encodeURIComponent(boardId)}`
}

function idFromHref(href: string | undefined | null, prefix: string): string | null {
    if (!href || !href.startsWith(prefix)) return null
    const encoded = href.slice(prefix.length).split(/[?#]/, 1)[0]
    if (!encoded) return null

    try {
        return decodeURIComponent(encoded)
    } catch {
        return encoded
    }
}

export function noteIdFromHref(href: string | undefined | null): string | null {
    return idFromHref(href, NOTE_LINK_PREFIX)
}

export function boardIdFromHref(href: string | undefined | null): string | null {
    return idFromHref(href, BOARD_LINK_PREFIX)
}

function walkLinks(value: unknown, prefix: string, links: Map<string, string>): void {
    if (Array.isArray(value)) {
        for (const entry of value) walkLinks(entry, prefix, links)
        return
    }
    if (!value || typeof value !== 'object') return

    const record = value as UnknownRecord
    const href = typeof record.href === 'string' ? record.href : null
    const id = idFromHref(href, prefix)

    if (id && !links.has(id)) {
        const text = inlineText(record.content).replace(/\s+/g, ' ').trim()
        links.set(id, text)
    }

    for (const key of ['content', 'children', 'rows', 'cells'] as const) {
        if (record[key]) walkLinks(record[key], prefix, links)
    }
}

// Documents are immutable strings, so a body's links are computed once and
// reused by the workspace indexes and every search keystroke. Callers get a
// copy; the cached entries are read-only.
const linkCache = new Map<string, Array<{ id: string; text: string }>>()

function extractLinks(
    body: string | undefined | null,
    prefix: string
): Array<{ id: string; text: string }> {
    const parsed = parseBlocks(body)
    if (!parsed) return []

    const key = `${prefix}\u0000${body}`
    const cached = linkCache.get(key)
    if (cached) return cached.map((link) => ({ ...link }))

    const links = new Map<string, string>()
    walkLinks(parsed, prefix, links)
    const result = Array.from(links, ([id, text]) => ({ id, text }))

    if (linkCache.size >= 240) {
        const oldest = linkCache.keys().next()
        if (!oldest.done) linkCache.delete(oldest.value)
    }
    linkCache.set(key, result)
    return result
}

/**
 * Every note this document points at, in the order the links appear. The text
 * is kept so a backlink can fall back to the link label when a note is gone.
 */
export function extractNoteLinks(body: string | undefined | null): Array<{
    noteId: string
    text: string
}> {
    return extractLinks(body, NOTE_LINK_PREFIX).map(({ id, text }) => ({ noteId: id, text }))
}

export function extractNoteLinkIds(body: string | undefined | null): string[] {
    return extractNoteLinks(body).map((link) => link.noteId)
}

/** Every board this document points at, in the order the links appear. */
export function extractBoardLinks(body: string | undefined | null): Array<{
    boardId: string
    text: string
}> {
    return extractLinks(body, BOARD_LINK_PREFIX).map(({ id, text }) => ({ boardId: id, text }))
}

export function extractBoardLinkIds(body: string | undefined | null): string[] {
    return extractBoardLinks(body).map((link) => link.boardId)
}
