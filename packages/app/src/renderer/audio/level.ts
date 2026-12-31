// Where talking begins.
export const SPEECH = 0.35

// 0 to 1, on a curve where ordinary speech fills most of the meter.
export function loudness(pcm: Uint8Array) {
  const samples = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.byteLength >> 1)
  let sum = 0
  for (const sample of samples) sum += sample * sample
  const rms = Math.sqrt(sum / Math.max(1, samples.length)) / 32768
  return Math.min(1, Math.sqrt(rms) * 2.2)
}
