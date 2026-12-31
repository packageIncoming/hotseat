import type { Problem } from '@hotseat/core'
import { useEffect, useState } from 'react'
import { Problems, messageOf } from '../parts.tsx'
import { topicName } from './choices.ts'
import './leetcode.css'

// Which LeetCode problem it was, for a graded session. Nothing for any other.
export function ProblemLine({ sessionId }: { sessionId: string }) {
  const [problem, setProblem] = useState<Problem | null>(null)
  const [wrong, setWrong] = useState<string | null>(null)
  const failed = (error: unknown) => setWrong(messageOf(error))
  useEffect(() => void window.hotseat.leetcode.problemOf(sessionId).then(setProblem, failed), [sessionId])

  if (!problem && !wrong) return null
  return (
    <div className="leetcode-line">
      {problem && (
        <p>
          LeetCode {problem.number}, {problem.difficulty.toLowerCase()}, {Math.round(problem.acceptance)}% accepted.
          {problem.topics.length > 0 && ` ${topicName(problem.topics.join(', '))}.`}{' '}
          <button className="txt" onClick={() => void window.hotseat.leetcode.showProblem(problem.slug).catch(failed)}>
            Open it on LeetCode
          </button>
        </p>
      )}
      <Problems list={wrong ? [wrong] : []} />
    </div>
  )
}
