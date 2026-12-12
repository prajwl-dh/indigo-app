import { describe, expect, it } from 'vitest'
import {
    EDGE_SCROLL_MAX,
    EDGE_SCROLL_ZONE,
    edgeScrollSpeed
} from '../../src/renderer/src/lib/edgeScroll'

const START = 100
const END = 900

describe('edgeScrollSpeed', () => {
    it('does not scroll away from both edges', () => {
        expect(edgeScrollSpeed(500, START, END)).toBe(0)
        expect(edgeScrollSpeed(START + EDGE_SCROLL_ZONE, START, END)).toBe(0)
        expect(edgeScrollSpeed(END - EDGE_SCROLL_ZONE, START, END)).toBe(0)
    })

    it('scrolls back near the start and forward near the end', () => {
        expect(edgeScrollSpeed(START, START, END)).toBe(-EDGE_SCROLL_MAX)
        expect(edgeScrollSpeed(END, START, END)).toBe(EDGE_SCROLL_MAX)
        expect(edgeScrollSpeed(START + 20, START, END)).toBeLessThan(0)
        expect(edgeScrollSpeed(END - 20, START, END)).toBeGreaterThan(0)
    })

    it('scrolls faster the closer the pointer gets to an edge', () => {
        const near = Math.abs(edgeScrollSpeed(END - 10, START, END))
        const far = Math.abs(edgeScrollSpeed(END - 70, START, END))
        expect(near).toBeGreaterThan(far)
        expect(far).toBeGreaterThan(0)
    })
})
