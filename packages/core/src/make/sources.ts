import { extname } from 'node:path'
import { inflateRawSync } from 'node:zlib'

// One of the person's own files. A PDF goes to the model as it is.
export type Source = { name: string } & ({ text: string } | { pdf: Uint8Array })

// About fifty thousand tokens, which is far more than an interview can use.
const MOST_TEXT = 200_000
// The API takes 128 MB in one request, and base64 makes a file a third larger.
const MOST_PDF = 20 * 1024 * 1024

// Fails with a sentence for the person if there is nothing in it to use.
export function readSource(name: string, bytes: Uint8Array): Source {
  const file = Buffer.from(bytes)
  switch (extname(name).toLowerCase()) {
    case '.pdf':
      if (file.indexOf('%PDF-') === -1) throw new Error(`${name} is not a real PDF. Save it as a PDF again.`)
      if (file.length > MOST_PDF) throw new Error(`${name} is too large. The most is 20 MB, so save it with smaller pictures.`)
      return { name, pdf: file }
    case '.docx':
      return { name, text: checked(name, wordText(name, file)) }
    case '.md':
    case '.markdown':
    case '.txt':
      return { name, text: checked(name, plainText(name, file)) }
    default:
      throw new Error(`${name} can't be read. Use a PDF, .docx, .md or .txt file.`)
  }
}

function checked(name: string, text: string): string {
  if (!text.trim()) throw new Error(`${name} has no text in it. If it is a picture of a page, save it as a PDF.`)
  if (text.length > MOST_TEXT) throw new Error(`${name} is too long. Keep only the parts about your own work.`)
  return text.trim()
}

function plainText(name: string, file: Buffer): string {
  if (file.includes(0)) throw new Error(`${name} is not a plain text file.`)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(file)
  } catch {
    // What older Windows programs write.
    return new TextDecoder('windows-1252').decode(file)
  }
}

function wordText(name: string, file: Buffer): string {
  let xml: string | undefined
  try {
    xml = fromZip(file, 'word/document.xml')?.toString('utf8')
  } catch {
    // Said below.
  }
  if (xml === undefined) throw new Error(`${name} can't be read as a Word document. Save it again as .docx, or as a PDF.`)
  // Text boxes are in there twice, the second time for old versions of Word.
  const parts = xml.replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, '').matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>|<w:tab\s*\/>|<w:(?:br|cr)\b[^>]*\/>|<\/w:p>/g)
  return [...parts].map(([tag, words]) => (words !== undefined ? unescaped(words) : tag.startsWith('<w:tab') ? '\t' : '\n')).join('')
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

const unescaped = (xml: string) =>
  xml.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, decimal, name) =>
    name ? (NAMED[name] ?? all) : String.fromCodePoint(hex ? parseInt(hex, 16) : Number(decimal)),
  )

// Just enough of the zip format to take one file out. The list of files is at the end.
function fromZip(zip: Buffer, wanted: string): Buffer | null {
  const end = zip.lastIndexOf('PK\x05\x06', zip.length, 'latin1')
  if (end === -1) return null
  let at = zip.readUInt32LE(end + 16)
  for (let left = zip.readUInt16LE(end + 10); left > 0; left--) {
    const name = zip.readUInt16LE(at + 28)
    if (zip.toString('utf8', at + 46, at + 46 + name) === wanted) {
      const start = zip.readUInt32LE(at + 42)
      const data = start + 30 + zip.readUInt16LE(start + 26) + zip.readUInt16LE(start + 28)
      const packed = zip.subarray(data, data + zip.readUInt32LE(at + 20))
      // A small file can unpack to a huge one.
      return zip.readUInt16LE(at + 10) === 0 ? packed : inflateRawSync(packed, { maxOutputLength: 20 * 1024 * 1024 })
    }
    at += 46 + name + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32)
  }
  return null
}
