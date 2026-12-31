const RATE = 24000
const NOTES = [523, 659, 784]
const NOTE_S = 0.45

// Three soft notes, in the same form as the interviewer's voice.
export function chime() {
  const each = Math.round(RATE * NOTE_S)
  const pcm = new Int16Array(each * NOTES.length)
  NOTES.forEach((pitch, note) => {
    for (let i = 0; i < each; i++) {
      const t = i / RATE
      const swell = Math.min(1, t / 0.02) * Math.exp(-5 * t) * Math.min(1, (NOTE_S - t) / 0.05)
      pcm[note * each + i] = Math.sin(2 * Math.PI * pitch * t) * swell * 0.3 * 32767
    }
  })
  return new Uint8Array(pcm.buffer)
}
