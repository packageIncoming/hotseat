import { dayFrom, type Day } from '@hotseat/core/days'
import type { PlanChange } from '@hotseat/core'
import { useEffect, useState } from 'react'
import type { Schedule } from '../../shared/schedule.ts'
import { messageOf } from '../parts.tsx'

const LOOK_MS = 60_000

export function useSchedule() {
  const [schedule, setSchedule] = useState<Schedule | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  const take = (asked: Promise<Schedule>) =>
    asked.then(
      (next) => {
        setSchedule(next)
        setProblem(null)
        return true
      },
      (error) => {
        setProblem(messageOf(error))
        return false
      },
    )
  const load = () => void take(window.hotseat.schedule.now())
  const change = (what: PlanChange) => take(window.hotseat.schedule.change(what))

  const today = schedule?.today
  useEffect(() => {
    load()
    window.addEventListener('focus', load)
    return () => window.removeEventListener('focus', load)
  }, [])
  // The app can be open past midnight.
  useEffect(() => {
    const timer = setInterval(() => today && today !== dayFrom(new Date()) && load(), LOOK_MS)
    return () => clearInterval(timer)
  }, [today])

  return { schedule, problem, change }
}

const noon = (day: Day) => new Date(`${day}T12:00:00`)
export const longDay = (day: Day) => noon(day).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
export const shortDay = (day: Day) => noon(day).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
export const monthName = (day: Day) => noon(day).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
