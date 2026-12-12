import type { PartialBlock } from '@blocknote/core'
import { describe, expect, it } from 'vitest'
import {
    blocksAreEmpty,
    blockIsEmpty,
    countWords,
    extractPlainText,
    inlineText,
    isDocumentEmpty,
    parseBlocks,
    previewBlocks,
    titleFromBody
} from '../../src/shared/util/noteDocument'

const text = (value: string): { type: 'text'; text: string; styles: object } => ({
    type: 'text',
    text: value,
    styles: {}
})

describe('previewBlocks', () => {
    it('keeps reading order and block kind for a read-only preview', () => {
        const body = JSON.stringify([
            { type: 'heading', props: {}, content: [text('A heading')], children: [] },
            { type: 'paragraph', props: {}, content: [text('Some prose')], children: [] },
            {
                type: 'checkListItem',
                props: { checked: true },
                content: [text('A task')],
                children: []
            }
        ])
        expect(previewBlocks(body)).toEqual([
            { text: 'A heading', kind: 'heading' },
            { text: 'Some prose', kind: 'paragraph' },
            { text: 'A task', kind: 'check' }
        ])
        expect(previewBlocks('')).toEqual([])
    })
})

describe('inlineText', () => {
    it('joins inline runs and nested content with spaces', () => {
        expect(inlineText([text('Hello'), text('world')])).toBe('Hello world')
        expect(inlineText({ content: [text('Nested')], children: [text('child')] })).toBe(
            ' Nested child'
        )
    })

    it('reads table rows and media captions', () => {
        expect(
            inlineText({
                type: 'tableContent',
                rows: [{ cells: [text('Day')] }, { cells: [text('Monday')] }]
            })
        ).toContain('Day')
        expect(inlineText({ type: 'image', props: { caption: 'A photograph' } })).toBe(
            ' A photograph'
        )
    })
})

describe('parseBlocks', () => {
    it('returns null for empty, malformed and non-document bodies', () => {
        expect(parseBlocks('')).toBeNull()
        expect(parseBlocks(null)).toBeNull()
        expect(parseBlocks('not json')).toBeNull()
        expect(parseBlocks(JSON.stringify({ type: 'paragraph' }))).toBeNull()
    })

    it('returns the block array for a document', () => {
        const body = JSON.stringify([{ type: 'paragraph', content: [text('Hi')] }])
        expect(parseBlocks(body)).toHaveLength(1)
    })
})

describe('emptiness', () => {
    it('treats text, code and media blocks as content', () => {
        expect(blockIsEmpty({ type: 'paragraph', content: [text('Hi')] })).toBe(false)
        expect(blockIsEmpty({ type: 'codeBlock', content: 'const answer = 42' })).toBe(false)
        expect(blockIsEmpty({ type: 'image', props: { url: 'a.png' } })).toBe(false)
        expect(blockIsEmpty({ type: 'paragraph', content: [] })).toBe(true)
    })

    it('looks through children', () => {
        const parent: PartialBlock = {
            type: 'paragraph',
            content: [],
            children: [{ type: 'paragraph', content: [text('Child')] }]
        }
        expect(blockIsEmpty(parent)).toBe(false)
        expect(blockIsEmpty({ ...parent, children: [{ type: 'paragraph', content: [] }] })).toBe(
            true
        )
    })

    it('answers for whole documents', () => {
        expect(blocksAreEmpty([{ type: 'paragraph', content: [] }])).toBe(true)
        expect(blocksAreEmpty([{ type: 'image', props: { url: 'a.png' } }])).toBe(false)
        expect(isDocumentEmpty('')).toBe(true)
        expect(isDocumentEmpty(JSON.stringify([{ type: 'paragraph', content: [] }]))).toBe(true)
        expect(isDocumentEmpty(JSON.stringify([{ type: 'image', props: { url: 'a.png' } }]))).toBe(
            false
        )
        expect(isDocumentEmpty('not json')).toBe(false)
    })
})

describe('plain text and titles', () => {
    it('collapses whitespace across blocks', () => {
        const body = JSON.stringify([
            { type: 'paragraph', content: [text('Hello'), text('world')] },
            { type: 'paragraph', content: [text('again')] }
        ])
        expect(extractPlainText(body)).toBe('Hello world again')
    })

    it('ignores a lone slash trigger as a title', () => {
        const body = JSON.stringify([{ type: 'paragraph', content: [text('/')] }])
        expect(titleFromBody(body)).toBe('')
    })

    it('truncates long titles', () => {
        const body = JSON.stringify([{ type: 'paragraph', content: [text('x'.repeat(100))] }])
        expect(titleFromBody(body, 10)).toBe('xxxxxxxxx…')
    })

    it('counts words', () => {
        expect(countWords('  one two  ')).toBe(2)
        expect(countWords('')).toBe(0)
    })
})
