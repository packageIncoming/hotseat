import { extname } from 'node:path'
import { inflateRawSync, inflateSync } from 'node:zlib'

// One of the person's own files. A PDF goes to the model as it is.
export type Source = { name: string } & ({ text: string } | { pdf: Uint8Array })

// About fifty thousand tokens, which is far more than an interview can use.
const MOST_TEXT = 200_000
// The API takes 128 MB in one request, and base64 makes a file a third larger.
const MOST_PDF = 20 * 1024 * 1024
// A page is about as much as three thousand tokens, and smaller models take no more pages than this.
const MOST_PAGES = 100
// A small file can unpack to a huge one.
const MOST_UNPACKED = { maxOutputLength: 20 * 1024 * 1024 }

// Fails with a sentence for the person if there is nothing in it to use.
export function readSource(name: string, bytes: Uint8Array): Source {
  const file = Buffer.from(bytes)
  switch (extname(name).toLowerCase()) {
    case '.pdf':
      return { name, pdf: checkedPdf(name, file) }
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
  if (text.length > MOST_TEXT) throw new Error(`${name} is too long. Copy the parts about your own work into a new file, and use that one.`)
  return text.trim()
}

// What the API would refuse, or would only take for a lot of money.
function checkedPdf(name: string, file: Buffer): Buffer {
  if (!file.includes('%PDF-') || !file.includes('startxref')) throw new Error(`${name} is not a real PDF, or a part of it is missing. Save it as a PDF again.`)
  if (file.length > MOST_PDF) throw new Error(`${name} is too large. The most is 20 MB, so print only the pages about your own work to a new PDF, and use that one.`)
  const raw = file.toString('latin1')
  if (/\/Encrypt\s*(\d+ \d+ R|<<)/.test(raw)) throw new Error(`${name} is protected, so it can't be read. Open it, print it to a new PDF, and use that one.`)
  const pages = pagesIn(file, raw)
  if (pages > MOST_PAGES) throw new Error(`${name} has ${pages} pages, and the most is ${MOST_PAGES}. Print only the ones about your own work to a new PDF, and use that one.`)
  return file
}

// As the PDF itself counts them. 0 when that can't be found, since the API counts them too.
function pagesIn(file: Buffer, raw: string): number {
  let most = 0
  const look = (part: string) => {
    for (const [, count] of part.matchAll(/<<(?=[^<>]*\/Pages\b)[^<>]*\/Count\s+(\d+)/g)) most = Math.max(most, Number(count))
  }
  look(raw)
  try {
    // Newer ones keep the count in a packed piece.
    for (let at = raw.indexOf('/ObjStm'); at !== -1; at = raw.indexOf('/ObjStm', at + 1)) {
      const start = /stream\r?\n/g
      start.lastIndex = at
      if (!start.exec(raw)) break
      look(inflateSync(file.subarray(start.lastIndex), MOST_UNPACKED).toString('latin1'))
    }
  } catch {
    // Packed in another way, or damaged.
  }
  return most
}

function plainText(name: string, file: Buffer): string {
  // What Notepad and PowerShell can write.
  if (file[0] === 0xff && file[1] === 0xfe) return new TextDecoder('utf-16le').decode(file)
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
  const [first, ...rest] = xml.split('<mc:Fallback>')
  const once = [first, ...rest.map((part) => part.split('</mc:Fallback>').slice(1).join(''))].join('')
  // Without the < in there, a damaged file could keep this busy for hours.
  const parts = once.matchAll(/<w:t(?: [^<>]*)?>([^<]*)<\/w:t>|<w:tab\s*\/>|<w:(?:br|cr)\b[^<>]*\/>|<\/w:p>/g)
  return [...parts].map(([tag, words]) => (words !== undefined ? unescaped(words) : tag.startsWith('<w:tab') ? '\t' : '\n')).join('')
}

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

const unescaped = (xml: string) =>
  xml.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, decimal, name) => {
    if (name) return NAMED[name] ?? all
    const point = hex ? parseInt(hex, 16) : Number(decimal)
    return point <= 0x10ffff ? String.fromCodePoint(point) : all
  })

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
      return zip.readUInt16LE(at + 10) === 0 ? packed : inflateRawSync(packed, MOST_UNPACKED)
    }
    at += 46 + name + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32)
  }
  return null
}
