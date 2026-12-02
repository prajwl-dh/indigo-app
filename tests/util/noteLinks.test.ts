import { describe, expect, it } from 'vitest'
import {
    boardHref,
    boardIdFromHref,
    extractBoardLinkIds,
    extractBoardLinks,
    extractNoteLinkIds,
    extractNoteLinks,
    noteHref,
    noteIdFromHref
} from '../../src/shared/util/noteLinks'

const text = (value: string): { type: 'text'; text: string; styles: object } => ({
    type: 'text',
    text: value,
    styles: {}
})

const link = (id: string, label: string): Record<string, unknown> => ({
    type: 'link',
    href: noteHref(id),
    content: [text(label)]
})

describe('note link hrefs', () => {
    it('round-trips a note id', () => {
        const href = noteHref('aa27a622-6b92-4009-8176-8c1cab6b590a')
        expect(href).toBe('indigo:note/aa27a622-6b92-4009-8176-8c1cab6b590a')
        expect(noteIdFromHref(href)).toBe('aa27a622-6b92-4009-8176-8c1cab6b590a')
    })

    it('encodes ids that need it', () => {
        expect(noteIdFromHref(noteHref('a b/c'))).toBe('a b/c')
    })

    it('ignores ordinary links and handles fragments', () => {
        expect(noteIdFromHref('https://example.com')).toBeNull()
        expect(noteIdFromHref(undefined)).toBeNull()
        expect(noteIdFromHref('indigo:note/abc?x=1')).toBe('abc')
    })
})

describe('extractNoteLinks', () => {
    it('finds nested links in children and tables, keeping the first label', () => {
        const body = JSON.stringify([
            {
                type: 'paragraph',
                content: [link('one', 'First link')],
                children: [
                    {
                        type: 'paragraph',
                        content: [link('two', 'Second link')],
                        children: []
                    }
                ]
            },
            {
                type: 'table',
                content: {
                    rows: [[[link('one', 'Duplicate')]], [[link('three', 'Third link')]]]
                },
                children: []
            },
            {
                type: 'paragraph',
                content: [text('No link here')],
                children: []
            }
        ])

        expect(extractNoteLinks(body)).toEqual([
            { noteId: 'one', text: 'First link' },
            { noteId: 'two', text: 'Second link' },
            { noteId: 'three', text: 'Third link' }
        ])
        expect(extractNoteLinkIds(body)).toEqual(['one', 'two', 'three'])
    })

    it('returns nothing for empty, malformed, or foreign documents', () => {
        expect(extractNoteLinks('')).toEqual([])
        expect(extractNoteLinks(null)).toEqual([])
        expect(extractNoteLinks('not json')).toEqual([])
        expect(
            extractNoteLinks(
                JSON.stringify([
                    {
                        type: 'paragraph',
                        content: [
                            {
                                type: 'link',
                                href: 'https://example.com',
                                content: [text('Web')]
                            }
                        ],
                        children: []
                    }
                ])
            )
        ).toEqual([])
    })
})

describe('board links', () => {
    const boardLink = (id: string, label: string): Record<string, unknown> => ({
        type: 'link',
        href: boardHref(id),
        content: [text(label)]
    })

    it('round-trips a board id without colliding with note links', () => {
        const href = boardHref('board-1')
        expect(href).toBe('indigo:board/board-1')
        expect(boardIdFromHref(href)).toBe('board-1')
        expect(noteIdFromHref(href)).toBeNull()
        expect(boardIdFromHref(noteHref('board-1'))).toBeNull()
    })

    it('finds board links alongside note links in a document', () => {
        const body = JSON.stringify([
            {
                type: 'paragraph',
                content: [link('note-1', 'A note'), boardLink('board-1', 'Sprint board')],
                children: [
                    {
                        type: 'paragraph',
                        content: [boardLink('board-2', 'Reading board')],
                        children: []
                    }
                ]
            }
        ])

        expect(extractBoardLinks(body)).toEqual([
            { boardId: 'board-1', text: 'Sprint board' },
            { boardId: 'board-2', text: 'Reading board' }
        ])
        expect(extractBoardLinkIds(body)).toEqual(['board-1', 'board-2'])
        expect(extractNoteLinkIds(body)).toEqual(['note-1'])
    })

    it('ignores malformed documents and query fragments', () => {
        expect(extractBoardLinkIds('not json')).toEqual([])
        expect(boardIdFromHref('indigo:board/abc?x=1')).toBe('abc')
    })
})
