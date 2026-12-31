// A day on the person's own calendar, like 2027-01-12. Never a moment, so no time zone and no
// clock change can move it.
export type Day = string

const DAY_MS = 86_400_000
const at = (day: Day) => Date.parse(`${day}T00:00:00Z`)

// The day it is where the person is.
export const dayFrom = (date: Date): Day =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

export const addDays = (day: Day, count: number): Day => new Date(at(day) + count * DAY_MS).toISOString().slice(0, 10)

// 0 is Sunday.
export const weekdayOf = (day: Day): number => new Date(at(day)).getUTCDay()

// How many days later the second one is.
export const daysTo = (from: Day, to: Day): number => (at(to) - at(from)) / DAY_MS

// Nobody plans for longer, and a year typed wrong would keep the computer busy for minutes.
export const FURTHEST_DAYS = 730

// Without the last one.
export const daysUntil = (from: Day, to: Day): Day[] => Array.from({ length: Math.max(0, daysTo(from, to)) }, (_, i) => addDays(from, i))
