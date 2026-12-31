// Puts Opus packets in an Ogg file, a page at a time, so that what is written so far always plays.
const CRC = Uint32Array.from({ length: 256 }, (_, i) => {
  let rest = i << 24
  for (let bit = 0; bit < 8; bit++) rest = (rest << 1) ^ (rest < 0 ? 0x04c11db7 : 0)
  return rest
})
// Opus time is always counted at 48 kHz.
const TICKS_PER_MS = 48
const FIRST_PAGE = 2

export const TAGS = new TextEncoder().encode('OpusTags\0\0\0\0\0\0\0\0')

export function createOgg() {
  let pages = 0
  let ticks = 0
  return function page(packets: Uint8Array[], ms: number) {
    const sizes = packets.flatMap(({ length }) => [...new Array<number>(Math.floor(length / 255)).fill(255), length % 255])
    const body = 27 + sizes.length
    const bytes = new Uint8Array(body + packets.reduce((sum, { length }) => sum + length, 0))
    const header = new DataView(bytes.buffer)
    ticks += ms * TICKS_PER_MS
    bytes.set(new TextEncoder().encode('OggS'))
    bytes[5] = pages === 0 ? FIRST_PAGE : 0
    header.setBigUint64(6, BigInt(ticks), true)
    header.setUint32(18, pages++, true)
    bytes[26] = sizes.length
    bytes.set(sizes, 27)
    let at = body
    for (const packet of packets) {
      bytes.set(packet, at)
      at += packet.length
    }
    let crc = 0
    for (const byte of bytes) crc = (crc << 8) ^ CRC[(crc >>> 24) ^ byte]!
    header.setUint32(22, crc, true)
    return bytes
  }
}
