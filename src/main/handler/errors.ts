/** Keeps the message of a real error; falls back when the throw was not one. */
export function friendlyError(error: unknown, fallback: string): Error {
    if (error instanceof Error && error.message) return error
    return new Error(fallback)
}
