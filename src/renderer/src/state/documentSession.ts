export type SaveHandler = () => Promise<boolean>

/** Toggles a task inside the open editor. True when the live document applied it. */
export type TaskToggleHandler = (noteId: string, blockId: string, checked: boolean) => boolean

/**
 * The save protocol between the workspace and the open editor. The workspace
 * owns navigation and needs to flush pending edits before leaving a page; the
 * editor owns the live document and is the only one that can flush it. This
 * module is the seam: registrations are typed, cleanup only clears the handler
 * it registered, and a failed save is reported as `false` rather than thrown.
 */
export class DocumentSession {
    private saveHandler: SaveHandler | null = null
    private taskToggleHandler: TaskToggleHandler | null = null

    /** Registers the editor's save. The returned cleanup is safe to run late. */
    registerSave(handler: SaveHandler): () => void {
        this.saveHandler = handler
        return () => {
            if (this.saveHandler === handler) this.saveHandler = null
        }
    }

    registerTaskToggle(handler: TaskToggleHandler): () => void {
        this.taskToggleHandler = handler
        return () => {
            if (this.taskToggleHandler === handler) this.taskToggleHandler = null
        }
    }

    /** True when there is nothing to flush or the flush succeeded. */
    async save(): Promise<boolean> {
        if (!this.saveHandler) return true
        try {
            return await this.saveHandler()
        } catch (error) {
            console.warn('[save] could not flush the editor', error)
            return false
        }
    }

    /** True when a live editor applied the toggle; false means fall back to disk. */
    toggleTask(noteId: string, blockId: string, checked: boolean): boolean {
        return this.taskToggleHandler?.(noteId, blockId, checked) ?? false
    }
}
