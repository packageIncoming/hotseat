import type { Count, Day, InterviewDraft, Kind, Plan, PlanChange, Practised } from '@hotseat/core'
import type { Api } from './api.ts'

export type Schedule = {
  today: Day
  kinds: Kind[]
  plan: Plan
  // For each interview that is still to come, by its id.
  counts: Record<string, Count[]>
  sessions: Practised[]
}

// `window.hotseat.schedule`. The plan is a file on this computer. No calendar outside the app is
// ever read or written.
export type ScheduleApi = {
  // What was done or missed since last time is worked in first.
  now(): Promise<Schedule>
  change(change: PlanChange): Promise<Schedule>
  // How it would come out, without saving it.
  preview(draft: InterviewDraft): Promise<Count[]>
  // Starts one that is planned. Not for LeetCode, which has its own way in.
  open(itemId: string, personaId: string | null, rematch: boolean): ReturnType<Api['open']>
}
