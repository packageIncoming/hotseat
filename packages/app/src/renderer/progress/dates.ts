export const yearOf = (date: string) => new Date(date).getFullYear()

export const shortDay = (date: string) => new Date(date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

// The year is left out while it is this one.
export const longDay = (date: string) =>
  new Date(date).toLocaleDateString(undefined, {
    month: 'long',
    day: 'numeric',
    year: yearOf(date) === new Date().getFullYear() ? undefined : 'numeric',
  })
