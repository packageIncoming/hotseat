import type { Level } from '../pack/schema.ts'
import type { AreaGrade, Report } from './types.ts'

// Solid is the middle. A 10 takes strong in every area.
const WORTH: Record<Level, number> = { miss: 0, thin: 2, solid: 5, strong: 10 }

export const worth = (level: Level | null) => (level === null ? null : WORTH[level])

// How a model that reads the report is told about an area with no level.
export const NOT_THEIRS = 'never came up, which was not their doing'

// The scale above, and levels that are given as strictly as now. Reports from before December 31, 2026
// say nothing about theirs. The levels were worth 0, 3.3, 6.7 and 10 then.
export const SCALE = 2

// Null when less than two thirds of it could be judged. Two good answers before the network was gone are no 10.
export function totalScore(areas: Pick<AreaGrade, 'level' | 'weight'>[]): number | null {
  const judged = areas.filter(({ level }) => level !== null)
  const weight = weightOf(judged)
  if (!weight || 3 * weight < 2 * weightOf(areas)) return null
  return Math.round((10 * judged.reduce((sum, { level, weight }) => sum + worth(level)! * weight, 0)) / weight) / 10
}

const weightOf = (areas: { weight: number }[]) => areas.reduce((sum, { weight }) => sum + weight, 0)

// So that every score counts the levels in the same way. Which levels they got stays as it was.
export function onThisScale(report: Report): Report {
  if (report.scale === SCALE) return report
  return { ...report, score: totalScore(report.areas), areas: report.areas.map((area) => ({ ...area, score: worth(area.level) })) }
}
