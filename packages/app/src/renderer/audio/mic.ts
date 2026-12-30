import workletUrl from './mic-worklet.ts?worker&url'

const MIC_RATE = 16000

const PROBLEMS: Record<string, string> = {
  NotFoundError: 'No microphone was found. Plug one in, then try again.',
  NotAllowedError: 'Hotseat is not allowed to use the microphone. Allow it in the privacy settings of your computer, then try again.',
}

// Calls `onPcm` with 0.1 s pieces of 16 kHz 16-bit mono sound. Returns a function that turns the microphone off.
export async function startMic(onPcm: (pcm: Uint8Array) => void): Promise<() => void> {
  const stream = await navigator.mediaDevices
    .getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    })
    .catch((error: DOMException) => {
      throw new Error(PROBLEMS[error.name] ?? 'The microphone could not be opened. Close other programs that may be using it, then try again.')
    })
  // Chromium converts the device's rate to the context's rate.
  const context = new AudioContext({ sampleRate: MIC_RATE })
  function stop() {
    for (const track of stream.getTracks()) track.stop()
    void context.close()
  }
  try {
    await context.audioWorklet.addModule(workletUrl)
  } catch (error) {
    stop()
    throw error
  }
  const worklet = new AudioWorkletNode(context, 'mic', { numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' })
  worklet.port.onmessage = (event: MessageEvent<ArrayBuffer>) => onPcm(new Uint8Array(event.data))
  context.createMediaStreamSource(stream).connect(worklet)
  return stop
}
