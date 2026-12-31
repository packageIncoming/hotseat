import type { SoundDevice } from '../../shared/api.ts'

type Kind = 'audioinput' | 'audiooutput'

// `standard` is what the system's default device is called, or '' where the system doesn't say.
// Without any device it is null.
export type DeviceList = { standard: string | null; devices: SoundDevice[] }

// Windows lists its defaults a second time, as entries of their own.
const DEFAULT = 'default'
const ALIASES = [DEFAULT, 'communications']

export const plainName = (label: string) => label.replace(/^Default( - )?/, '')

export async function listDevices(kind: Kind): Promise<DeviceList> {
  const all = (await navigator.mediaDevices.enumerateDevices()).filter((device) => device.kind === kind)
  return {
    standard: all.length === 0 ? null : plainName(all.find(({ deviceId }) => deviceId === DEFAULT)?.label ?? ''),
    devices: all.filter(({ deviceId }) => !ALIASES.includes(deviceId)).map(({ deviceId, label }) => ({ id: deviceId, label })),
  }
}

// A headset in another USB port comes back with a new id and the same name.
export const findDevice = ({ devices }: DeviceList, choice: SoundDevice | null) =>
  choice && (devices.find(({ id }) => id === choice.id) ?? devices.find(({ label }) => label === choice.label))

// Runs one at a time. Devices come and go in bursts, and two switches at once would undo each other.
export function oneAtATime<T>(work: () => Promise<T>): () => Promise<T> {
  let last: Promise<unknown> = Promise.resolve()
  return () => {
    const next = last.then(work)
    last = next.catch(() => {})
    return next
  }
}
