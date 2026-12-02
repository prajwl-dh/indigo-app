import { describe, expect, it } from 'vitest'
import type { Board } from '../../src/shared/model/board'
import type { Note } from '../../src/shared/model/note'
import { boardHref, noteHref } from '../../src/shared/util/noteLinks'
import { buildNoteGraph } from '../../src/shared/util/noteGraph'

function note(id: string, title: string, links: string[] = [], isInTrash = false): Note {
    const content = links.length
        ? [
              {
                  type: 'paragraph',
                  content: links.map((target) => ({
                      type: 'link',
                      href: noteHref(target),
                      content: [{ type: 'text', text: target, styles: {} }]
                  })),
                  children: []
              }
          ]
        : [{ type: 'paragraph', content: [], children: [] }]

    return {
        id,
        title,
        body: JSON.stringify(content),
        lastModified: new Date(2026, 0, 1).toISOString(),
        createdAt: new Date(2026, 0, 1).toISOString(),
        isFavorite: false,
        isInTrash,
        tags: [],
        color: null
    }
}

describe('buildNoteGraph', () => {
    it('builds directed incoming and outgoing links', () => {
        const notes = [note('a', 'Alpha', ['b']), note('b', 'Beta', ['c']), note('c', 'Gamma')]

        const graph = buildNoteGraph(notes, { focusId: 'b', scope: 'all' })

        expect(graph.nodes.map((node) => node.id)).toEqual(['b', 'a', 'c'])
        expect(graph.nodes.find((node) => node.id === 'a')?.outgoing).toEqual(['b'])
        expect(graph.nodes.find((node) => node.id === 'b')?.incoming).toEqual(['a'])
        expect(graph.nodes.find((node) => node.id === 'b')?.outgoing).toEqual(['c'])
        expect(graph.nodes.find((node) => node.id === 'b')?.degree).toBe(2)
        expect(graph.edges).toEqual([
            { source: 'a', target: 'b' },
            { source: 'b', target: 'c' }
        ])
    })

    it('keeps a local graph to the focus note and its neighbours', () => {
        const notes = [
            note('focus', 'Focus', ['out']),
            note('out', 'Outgoing', ['far']),
            note('in', 'Incoming', ['focus']),
            note('far', 'Far away'),
            note('trash', 'Trashed', ['focus'], true)
        ]

        const graph = buildNoteGraph(notes, { focusId: 'focus', scope: 'local' })

        expect(graph.nodes.map((node) => node.id).sort()).toEqual(['focus', 'in', 'out'])
        expect(graph.edges).toEqual(
            expect.arrayContaining([
                { source: 'focus', target: 'out' },
                { source: 'in', target: 'focus' }
            ])
        )
        expect(graph.nodes.some((node) => node.id === 'far')).toBe(false)
        expect(graph.nodes.some((node) => node.id === 'trash')).toBe(false)
    })

    it('ignores self links and links to missing or trashed notes', () => {
        const notes = [
            note('a', 'Alpha', ['a', 'missing', 'trash']),
            note('trash', 'Trashed', ['a'], true)
        ]

        const graph = buildNoteGraph(notes, { focusId: 'a', scope: 'all' })

        expect(graph.nodes.map((node) => node.id)).toEqual(['a'])
        expect(graph.edges).toEqual([])
    })

    it('caps a large library but keeps the focus note', () => {
        const notes = Array.from({ length: 8 }, (_, index) =>
            note(`n${index}`, `Note ${index}`, index === 7 ? [] : [`n${index + 1}`])
        )

        const graph = buildNoteGraph(notes, { focusId: 'n7', scope: 'all', limit: 3 })

        expect(graph.truncated).toBe(true)
        expect(graph.nodes).toHaveLength(3)
        expect(graph.nodes.some((node) => node.id === 'n7')).toBe(true)
    })

    it('returns an empty graph when the focus note is missing', () => {
        expect(buildNoteGraph([note('a', 'Alpha')], { focusId: 'gone' })).toEqual({
            nodes: [],
            edges: [],
            truncated: false
        })
    })
})

describe('note graph with boards', () => {
    const timestamp = new Date(2026, 0, 1).toISOString()

    function boardWithLinks(id: string, title: string, noteIds: string[] = []): Board {
        return {
            id,
            title,
            columns: [
                {
                    id: `${id}-column`,
                    title: 'To do',
                    cards: noteIds.map((noteId, index) => ({
                        id: `${id}-card-${index}`,
                        title: `Card ${index}`,
                        description: '',
                        links: [{ kind: 'note', noteId }],
                        createdAt: timestamp
                    }))
                }
            ],
            createdAt: timestamp,
            lastModified: timestamp
        }
    }

    function noteWithBoardLink(id: string, title: string, boardIds: string[] = []): Note {
        const content = boardIds.length
            ? [
                  {
                      type: 'paragraph',
                      content: boardIds.map((target) => ({
                          type: 'link',
                          href: boardHref(target),
                          content: [{ type: 'text', text: target, styles: {} }]
                      })),
                      children: []
                  }
              ]
            : [{ type: 'paragraph', content: [], children: [] }]

        return {
            id,
            title,
            body: JSON.stringify(content),
            lastModified: timestamp,
            createdAt: timestamp,
            isFavorite: false,
            isInTrash: false,
            tags: [],
            color: null
        }
    }

    it('shows boards as nodes linked from notes, and cards linked back to notes', () => {
        const notes = [noteWithBoardLink('n1', 'Sprint note', ['b1'])]
        const boards = [boardWithLinks('b1', 'Sprint board', ['n1'])]

        const graph = buildNoteGraph(notes, { boards, focusId: 'n1', scope: 'local' })

        expect(graph.nodes.map((node) => node.id)).toEqual(['n1', 'b1'])
        expect(graph.nodes.find((node) => node.id === 'b1')?.kind).toBe('board')
        expect(graph.nodes.find((node) => node.id === 'n1')?.kind).toBe('note')
        expect(graph.edges).toEqual(
            expect.arrayContaining([
                { source: 'n1', target: 'b1' },
                { source: 'b1', target: 'n1' }
            ])
        )
    })

    it('keeps board nodes in the all view without breaking the note limit', () => {
        const notes = [note('n1', 'One'), note('n2', 'Two')]
        const boards = [boardWithLinks('b1', 'A board')]

        const graph = buildNoteGraph(notes, { boards, scope: 'all' })

        expect(graph.nodes).toHaveLength(3)
        expect(graph.nodes.some((node) => node.id === 'b1' && node.kind === 'board')).toBe(true)
    })
})
