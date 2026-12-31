// Your chair in the order it goes together. It is only whole when the interview is ready.
const PARTS = [
  'M20 168H66V320H20Z',
  'M20 36H66V168H20Z',
  'M66 168H128V214H66Z',
  'M128 168A92 92 0 0 1 220 260H174A46 46 0 0 0 128 214Z',
  'M174 260H220V320H174Z',
]

export const HalfBuilt = ({ done }: { done: number }) => (
  <svg className="chair my-chair half-built" viewBox="0 0 240 320" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
    {PARTS.map((part, i) => (
      <path key={part} d={part} className={i < Math.floor(done * PARTS.length) ? undefined : 'to-come'} />
    ))}
  </svg>
)
