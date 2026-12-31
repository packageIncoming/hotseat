// In Chromium, and not yet in TypeScript's DOM types.
interface AudioContextOptions {
  sinkId?: string | { type: 'none' }
}
interface AudioContext {
  readonly sinkId: string | { type: 'none' }
  setSinkId(id: string): Promise<void>
  onerror: ((event: Event) => void) | null
}
