import { dayFrom, type Day } from '@hotseat/core/days'
import { useEffect, useState } from 'react'

const LOOK_MS = 60_000

// The day it is. The app can be open past midnight, asleep for a week, or in another time zone by now.
export function useToday(): Day {
  const [today, setToday] = useState(() => dayFrom(new Date()))
  useEffect(() => {
    const look = () => setToday(dayFrom(new Date()))
    const timer = setInterval(look, LOOK_MS)
    window.addEventListener('focus', look)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', look)
    }
  }, [])
  return today
}
