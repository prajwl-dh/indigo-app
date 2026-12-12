import type { PartialBlock } from '@blocknote/core'

/**
 * Reading a saved BlockNote document. Every consumer that needs to know what a
 * note says (search, links, tasks, export, the editor, draft pruning) goes
 * through this module instead of walking the JSON itself.
 */

type UnknownRecord = Record<string, unknown>

const NON_TEXT_BLOCK_TYPES = new Set(['image', 'video', 'audio', 'file', 'table', 'divider'])

/**
 * Concatenates the readable text of inline content: text runs, nested
 * content, table rows and cells, and media captions. Whitespace is not
 * normalized here; callers that render a single line collapse it themselves.
 */
export function inlineText(content: unknown): string {
    if (typeof content === 'string') return content
    if (Array.isArray(content)) return content.map(inlineText).join(' ')
    if (!content || typeof content !== 'object') return ''

    const record = content as UnknownRecord

    if (typeof record.text === 'string') return record.text

    let text = ''
    for (const key of ['content', 'children', 'rows', 'cells'] as const) {
        if (record[key]) text += ` ${inlineText(record[key])}`
    }

    if (record.props && typeof record.props === 'object') {
        const props = record.props as UnknownRecord
        for (const key of ['caption', 'name'] as const) {
            if (typeof props[key] === 'string' && props[key]) text += ` ${props[key]}`
        }
    }

    return text
}

/**
 * Parses a saved body into blocks. Returns null when the body is empty or is
 * not a BlockNote document, so callers can treat unreadable files the same as
 * empty ones without each writing its own try/catch.
 */
export function parseBlocks(body: string | undefined | null): PartialBlock[] | null {
    if (!body || body.trim() === '') return null
    try {
        const parsed = JSON.parse(body) as unknown
        return Array.isArray(parsed) ? (parsed as PartialBlock[]) : null
    } catch {
        return null
    }
}

/**
 * True when a block carries nothing readable: no text content, no media
 * payload, and no non-empty children.
 */
export function blockIsEmpty(block: PartialBlock): boolean {
    const content = block.content
    const children = block.children

    // Media blocks keep their payload in props rather than content.
    if (typeof block.type === 'string' && NON_TEXT_BLOCK_TYPES.has(block.type)) return false

    if (typeof content === 'string') {
        // Code blocks store their text as a plain string.
        if (content.trim().length > 0) return false
    } else if (Array.isArray(content)) {
        if (inlineText(content).trim().length > 0) return false
    } else if (content && typeof content === 'object') {
        // Media, tables and other non-inline blocks count as content.
        return false
    }

    if (Array.isArray(children) && children.length > 0) {
        return children.every((child) => blockIsEmpty(child))
    }

    return true
}

/** True when every block in the document is empty. */
export function blocksAreEmpty(blocks: PartialBlock[]): boolean {
    return blocks.every((block) => blockIsEmpty(block))
}

/** True when a saved body holds no readable content. */
export function isDocumentEmpty(body: string | undefined | null): boolean {
    if (!body || body.trim() === '') return true
    const blocks = parseBlocks(body)
    if (!blocks) return false
    return blocksAreEmpty(blocks)
}

const textCache = new Map<string, string>()

/**
 * The slash trigger on its own is an editing state, not content: BlockNote
 * puts "/" in the paragraph before the writer has picked a block type. It
 * should never become a note title, even if the draft is left mid-command.
 */
const LONE_SLASH_TRIGGER = /^\/\s*$/

function readBlocks(value: unknown): string {
    if (Array.isArray(value)) return value.map(readBlocks).join(' ')
    if (!value || typeof value !== 'object') return ''
    return inlineText(value)
}

/**
 * Parses a BlockNote document without instantiating an editor. Used for search,
 * excerpts and word counts. Documents are immutable strings, so the result is
 * cached for list rendering.
 */
export function extractPlainText(body: string | undefined | null): string {
    if (!body || body.trim() === '') return ''

    const cached = textCache.get(body)
    if (cached !== undefined) return cached

    const blocks = parseBlocks(body)
    const text = blocks ? readBlocks(blocks).replace(/\s+/g, ' ').trim() : ''

    if (textCache.size >= 240) {
        const oldest = textCache.keys().next()
        if (!oldest.done) textCache.delete(oldest.value)
    }
    textCache.set(body, text)
    return text
}

/**
 * Every saved note needs a title. When the writer leaves the title empty but
 * has written a body, the opening words become the title instead of losing the
 * note or filing it as "Untitled".
 */
export function titleFromBody(body: string | undefined | null, maxLength = 80): string {
    const text = extractPlainText(body)
    if (!text || LONE_SLASH_TRIGGER.test(text)) return ''
    if (text.length <= maxLength) return text
    return `${text.slice(0, maxLength - 1).trimEnd()}…`
}

export type PreviewBlock = {
    text: string
    kind: 'heading' | 'paragraph' | 'check' | 'quote'
}

/**
 * Top-level blocks as readable text, in order. Used by read-only previews that
 * need the document's shape without instantiating an editor.
 */
export function previewBlocks(body: string | undefined | null): PreviewBlock[] {
    const blocks = parseBlocks(body)
    if (!blocks) return []

    const result: PreviewBlock[] = []
    for (const block of blocks) {
        const text = inlineText(block.content).replace(/\s+/g, ' ').trim()
        if (!text) continue

        const kind =
            block.type === 'heading'
                ? 'heading'
                : block.type === 'checkListItem'
                  ? 'check'
                  : block.type === 'quote'
                    ? 'quote'
                    : 'paragraph'
        result.push({ text, kind })
    }
    return result
}

export function countWords(text: string): number {
    const trimmed = text.trim()
    if (!trimmed) return 0
    return trimmed.split(/\s+/u).length
}
