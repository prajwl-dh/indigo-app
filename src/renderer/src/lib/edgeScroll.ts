/** How close to an edge a drag has to be before the board starts scrolling. */
export const EDGE_SCROLL_ZONE = 84
export const EDGE_SCROLL_MAX = 18

/**
 * Scroll speed for a pointer near the start or end of a track, in pixels per
 * frame. The closer to the edge, the faster; away from both edges it is zero.
 */
export function edgeScrollSpeed(position: number, start: number, end: number): number {
    const fromStart = position - start
    const fromEnd = end - position

    if (fromStart < EDGE_SCROLL_ZONE) {
        return -Math.ceil(((EDGE_SCROLL_ZONE - fromStart) / EDGE_SCROLL_ZONE) * EDGE_SCROLL_MAX)
    }
    if (fromEnd < EDGE_SCROLL_ZONE) {
        return Math.ceil(((EDGE_SCROLL_ZONE - fromEnd) / EDGE_SCROLL_ZONE) * EDGE_SCROLL_MAX)
    }
    return 0
}
