// Just enough of the tar format to send a folder through stdin.
export function tar(files: Iterable<[path: string, content: string | Uint8Array]>): Buffer {
  const blocks: Buffer[] = []
  const add = (path: string, content: Buffer, type: string) => {
    const name = Buffer.from(path)
    if (name.length > 100) add('././@LongLink', Buffer.from(path + '\0'), 'L')
    const header = Buffer.alloc(512)
    name.copy(header, 0, 0, 100)
    // Windows has no executable bit, so scripts are recognized by their first line.
    header.write(content.subarray(0, 2).toString() === '#!' ? '0000755' : '0000644', 100)
    header.write('0000000', 108)
    header.write('0000000', 116)
    header.write(content.length.toString(8).padStart(11, '0'), 124)
    header.write('00000000000', 136)
    header.write('        ', 148)
    header.write(type, 156)
    header.write('ustar  ', 257)
    const sum = header.reduce((total, byte) => total + byte, 0)
    header.write(sum.toString(8).padStart(6, '0') + '\0 ', 148)
    blocks.push(header, content, Buffer.alloc((512 - (content.length % 512)) % 512))
  }
  for (const [path, content] of files) add(path, Buffer.from(content), '0')
  blocks.push(Buffer.alloc(1024))
  return Buffer.concat(blocks)
}
