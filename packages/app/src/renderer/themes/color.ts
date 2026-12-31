type Rgb = [number, number, number]

const rgb = (hex: string): Rgb => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as Rgb

export function mix(from: string, to: string, share: number) {
  const [a, b] = [rgb(from), rgb(to)]
  return `#${a.map((value, i) => Math.round(value + (b[i]! - value) * share).toString(16).padStart(2, '0')).join('')}`
}

export function brightness(hex: string) {
  const [r, g, b] = rgb(hex).map((value) => {
    const share = value / 255
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4
  }) as Rgb
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

// The ratio that the accessibility guidelines use. Text needs 4.5, and shapes and edges need 3.
export function contrast(one: string, other: string) {
  const [dark, light] = [brightness(one), brightness(other)].sort((a, b) => a - b) as [number, number]
  return (light + 0.05) / (dark + 0.05)
}

export const TEXT = 4.5
export const SHAPE = 3

export const reads = (color: string, on: string[], need: number) => on.every((ground) => contrast(color, ground) >= need)

// The nearest shade that can be seen on all of them, or on the first if there is none.
export function readable(color: string, on: string[], need: number) {
  for (let step = 0; step <= 50; step++) {
    for (const end of ['#ffffff', '#000000']) {
      const shade = mix(color, end, step / 50)
      if (reads(shade, on, need)) return shade
    }
  }
  return labelOn(on[0]!)
}

// What to write in on a filled color.
export function labelOn(ground: string, first: string[] = []) {
  const shown = (color: string) => contrast(color, ground) >= TEXT
  return [...first, '#ffffff'].find(shown) ?? '#000000'
}
