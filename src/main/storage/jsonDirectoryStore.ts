import { promises as fs } from 'node:fs'
import path from 'node:path'

/** One file per record, named by an id that is safe to put in a path. */
export const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/

export function isRecord(value: unknown): value is Record<string, unknown> {
    return !!value && typeof value === 'object' && !Array.isArray(value)
}

/**
 * A directory of JSON documents with serialized, durable writes. The queue
 * keeps operations from interleaving, and every write is flushed, renamed and
 * then made durable by syncing the directory. Domain stores (notes, boards)
 * keep only their parsing and policy on top of this module.
 */
export class JsonDirectoryStore {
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

    /** Runs one operation at a time, in the order they were requested. */
    enqueue<Result>(task: () => Promise<Result>): Promise<Result> {
        const result = this.queue.then(task, task)
        this.queue = result.then(
            () => undefined,
            () => undefined
        )
        return result
    }

    /** The JSON file for one record id. */
    filePath(id: string, kind: string): string {
        if (!SAFE_ID.test(id)) throw new Error(`That ${kind} identifier is not valid.`)
        return path.join(this.directory, `${id}.json`)
    }

    async writeJson(filePath: string, value: unknown): Promise<void> {
        await this.writeAtomic(filePath, `${JSON.stringify(value, null, 2)}\n`)
    }

    async remove(filePath: string): Promise<void> {
        await fs.rm(filePath, { force: true })
    }

    /**
     * Writes a file beside its final name, flushes the bytes, renames it into
     * place and syncs the directory. A crash leaves either the old file or the
     * new one, never a half-written document.
     */
    async writeAtomic(filePath: string, contents: string): Promise<void> {
        const temporary = `${filePath}.${process.pid}.${Date.now()}.tmp`
        const directory = path.dirname(filePath)
        await fs.mkdir(directory, { recursive: true })

        let handle: Awaited<ReturnType<typeof fs.open>> | null = null
        try {
            handle = await fs.open(temporary, 'w', 0o600)
            await handle.writeFile(contents, 'utf8')
            // Flush the bytes before the rename. Without this a power loss can
            // leave the rename durable but the file contents empty.
            await handle.sync()
            await handle.close()
            handle = null

            await fs.rename(temporary, filePath)
            await this.syncDirectory(directory)
        } catch (error) {
            if (handle) await handle.close().catch(() => undefined)
            await fs.rm(temporary, { force: true }).catch(() => undefined)
            throw error
        }
    }

    private async syncDirectory(directory: string): Promise<void> {
        // The rename itself is made durable by syncing the directory. Some
        // platforms (and some network filesystems) do not support this; the
        // file write has already been flushed, so it is safe to continue.
        let handle: Awaited<ReturnType<typeof fs.open>> | null = null
        try {
            handle = await fs.open(directory, 'r')
            await handle.sync()
        } catch {
            // Not every platform allows a directory to be opened or synced.
        } finally {
            await handle?.close().catch(() => undefined)
        }
    }
}
