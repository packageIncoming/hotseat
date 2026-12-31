import type { SoundDevice } from '../../shared/api.ts'
import { messageOf } from '../parts.tsx'
import { findDevice, listDevices, oneAtATime, plainName } from './devices.ts'
import workletUrl from './mic-worklet.ts?worker&url'
import { watchSilence } from './silence.ts'
import { setTrouble } from './trouble.ts'

const MIC_RATE = 16000
const RETRY_MS = 2000

const PROBLEMS: Record<string, string> = {
  NotFoundError: 'No microphone was found. Plug one in.',
  NotAllowedError: navigator.userAgent.includes('Windows')
    ? 'Your computer is blocking the microphone. Open Windows Settings, Privacy & security, Microphone, and let desktop apps use it.'
    : 'Your computer is blocking the microphone. Allow it in the privacy settings.',
}

const open = (id?: string) =>
  navigator.mediaDevices
    .getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
        ...(id && { deviceId: { exact: id } }),
      },
    })
    .catch((error: DOMException) => {
      throw new Error(PROBLEMS[error.name] ?? 'The microphone could not be opened. Close other programs that may be using it.')
    })

// Calls `onPcm` with 0.1 s pieces of 16 kHz 16-bit mono sound. Returns a function that turns the microphone off.
// Uses the microphone saved in Settings unless given another one. When that one isn't connected, it uses the
// system's default, and goes back when it is.
export async function startMic(onPcm: (pcm: Uint8Array) => void, choice?: SoundDevice | null): Promise<() => void> {
  const wanted = choice === undefined ? (await window.hotseat.settings()).mic : choice

  // Chromium converts the device's rate to the context's rate.
  // Tied to no speaker, because a speaker that is unplugged stops every context that plays through it.
  const context = new AudioContext({ sampleRate: MIC_RATE, sinkId: { type: 'none' } })
  let track: MediaStreamTrack | null = null
  let source: MediaStreamAudioSourceNode | null = null
  let worklet: AudioWorkletNode
  let missing: string | null = null
  let stopped = false
  let retry: ReturnType<typeof setTimeout> | undefined
  let watch = (_pcm: Uint8Array) => {}

  function drop() {
    track?.stop()
    source?.disconnect()
    track = source = null
  }

  const tune = oneAtATime(async () => {
    if (stopped) return
    const list = await listDevices('audioinput')
    const device = findDevice(list, wanted)
    const live = track?.readyState === 'live'
    const before = track && plainName(track.label)
    if (live && (device ? track?.getSettings().deviceId === device.id : before === list.standard)) return

    // A device can be listed and still not open, when another program holds it.
    const chosen = device ? await open(device.id).catch(() => null) : null
    const stream = chosen ?? (await open())
    if (stopped) return stream.getTracks().forEach((one) => one.stop())
    drop()
    track = stream.getAudioTracks()[0]!
    watch = watchSilence(track)
    track.onended = () => void recover()
    source = context.createMediaStreamSource(stream)
    source.connect(worklet)

    const name = plainName(track.label)
    if (wanted && !chosen) missing = wanted.label
    else if (before !== null && (!live || (before && !list.devices.some(({ label }) => label === before)))) missing = before || 'Your microphone'
    if (chosen || name === missing) missing = null
    const instead = name || "your computer's default microphone"
    setTrouble('mic', missing ? { message: `${missing} isn't available. Using ${instead}.`, broken: false } : null)
  })

  async function recover() {
    try {
      await tune()
    } catch (error) {
      if (stopped || track?.readyState === 'live') return
      setTrouble('mic', { message: messageOf(error), broken: true })
      clearTimeout(retry)
      retry = setTimeout(() => void recover(), RETRY_MS)
    }
  }
  const changed = () => void recover()

  function stop() {
    stopped = true
    clearTimeout(retry)
    navigator.mediaDevices.removeEventListener('devicechange', changed)
    drop()
    void context.close()
    setTrouble('mic', null)
  }

  try {
    await context.audioWorklet.addModule(workletUrl)
    worklet = new AudioWorkletNode(context, 'mic', { numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' })
    worklet.port.onmessage = (event: MessageEvent<ArrayBuffer>) => {
      const pcm = new Uint8Array(event.data)
      watch(pcm)
      onPcm(pcm)
    }
    await tune()
  } catch (error) {
    stop()
    throw error
  }
  navigator.mediaDevices.addEventListener('devicechange', changed)
  return stop
}
