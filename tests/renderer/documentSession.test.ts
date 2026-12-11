import { afterEach, describe, expect, it, vi } from 'vitest'
import { DocumentSession } from '../../src/renderer/src/state/documentSession'

afterEach(() => {
    vi.restoreAllMocks()
})

describe('DocumentSession', () => {
    it('succeeds when no editor is registered', async () => {
        expect(await new DocumentSession().save()).toBe(true)
    })

    it('clears only the handler it registered', async () => {
        const session = new DocumentSession()
        const first = vi.fn(async () => true)
        const second = vi.fn(async () => true)

        const clearFirst = session.registerSave(first)
        session.registerSave(second)
        clearFirst()

        expect(await session.save()).toBe(true)
        expect(second).toHaveBeenCalled()
        expect(first).not.toHaveBeenCalled()
    })

    it('reports a failed or throwing save as false', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {})
        const session = new DocumentSession()

        session.registerSave(async () => false)
        expect(await session.save()).toBe(false)

        session.registerSave(async () => {
            throw new Error('disk full')
        })
        expect(await session.save()).toBe(false)
    })

    it('routes a task toggle to the live editor and falls back when absent', () => {
        const session = new DocumentSession()
        const toggle = vi.fn(() => true)

        const clear = session.registerTaskToggle(toggle)
        expect(session.toggleTask('n1', 'b1', true)).toBe(true)
        expect(toggle).toHaveBeenCalledWith('n1', 'b1', true)

        clear()
        expect(session.toggleTask('n1', 'b1', true)).toBe(false)
    })
})
