// Errors cross from the main process as plain messages, without Electron's wrapping.
export type Reply = { ok: true; value: unknown } | { ok: false; message: string }
