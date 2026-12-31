// The order to try them in when one is picked at random: those they never had come first, and the
// one from last time only when nothing else is left. `had` starts with last time's.
export function surpriseOrder(ids: string[], had: string[]): string[] {
  const turn = (id: string) => (id === had[0] ? 2 : had.includes(id) ? 1 : 0)
  return ids
    .map((id) => ({ id, at: turn(id) + Math.random() }))
    .sort((a, b) => a.at - b.at)
    .map(({ id }) => id)
}
