import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { deflateRawSync, deflateSync } from 'node:zlib'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { cardOf, loadPack, makeFromProjects, readSource, type Models, type ProjectsRequest } from '../src/index.ts'

let packsDir: string
beforeEach(async () => void (packsDir = await mkdtemp(join(tmpdir(), 'hotseat-projects-'))))
afterEach(() => rm(packsDir, { recursive: true, force: true }))

const RESUME = 'Maya Okonjo, 555 0142\nTidewatch: a flood warning site\n- Handles 2 million readings a day\n  with sub-second dashboards\n- Moved it to the Zürich office'.normalize('NFD')

const claim = (quote: string) => ({ file: 'cv.md', quote, doubt: 'Measured how?', asks: ['Where do they go?', 'How do you know?', 'What breaks first?'], knows: 'How it was timed.', hollow: 'Repeats the number.' })
const topic = (name: string, ...quotes: string[]) => ({ name, says: 'A site.', claims: quotes.map(claim), chunks: [], say: `Walk me through ${name}.`, last: "What still isn't good?" })

const make = (reply: object, more: Partial<ProjectsRequest> = {}) =>
  makeFromProjects({
    request: { resume: readSource('cv.md', Buffer.from(RESUME)), others: [], repos: [], walk: false, posting: '', project: '', minutes: 30, depth: 'both', ...more },
    models: { json: async () => reply } as unknown as Models,
    packsDir,
    signal: new AbortController().signal,
  })

test('asks only about claims that are in the files', async () => {
  const topics = [topic('Tidewatch', 'Handles 2 million readings a day with sub-second dashboards', 'Moved it to the Zürich office', 'Runs on nine hundred servers'), topic('Moonshot', 'Beat every rival')]
  const made = await make({ problem: null, job: null, topics, key_terms: ['Tidewatch'] })
  const loaded = await loadPack(made.ok ? made.dir : '')
  if (!loaded.ok) throw new Error(loaded.problems.join('\n'))
  expect(cardOf(loaded.pack)).toMatchObject({ type: 'behavioral', projects: true, minutes: 30 })
  expect(loaded.pack.stages.map(({ title }) => title)).toEqual(['Tidewatch'])
  expect(JSON.stringify(loaded.pack)).toMatch(/sub-second dashboards[^]*Zürich/)
  expect(JSON.stringify(loaded.pack)).not.toMatch(/nine hundred|rival/)
})

test('shows only lines of code that are there', async () => {
  const code = Array.from({ length: 80 }, (_, i) => `line_${i + 1} = ${i + 1}`).join('\n')
  const chunk = (first: number, last: number, line: string, path = 'tide/app.py') => ({
    path, first, last, line, why: 'The heart.', covers: 'It counts.', asks: ['Why?', 'What breaks it?'],
    mismatch: { claim: first === 1 ? 'Handles 2 million readings a day' : 'Made of gold', shows: 'It counts to eighty.' },
  })
  const chunks = [chunk(70, 90, 'line_71 = 71'), chunk(5, 9, 'line_40 = 40'), chunk(1, 79, 'line_2 = 2'), chunk(1, 9, 'line_2 = 2', 'tide/none.py'), chunk(1, 9, 'line_2 = 2'), chunk(20, 24, 'line_21 = 21')]
  const repo = { name: 'tide', commit: 'abc', files: { 'app.py': `${code}\n` }, secrets: ['.env'], tooLong: [], by: {} }
  const made = await make({ problem: null, job: null, topics: [{ ...topic('Tidewatch', 'sub-second dashboards'), chunks }], key_terms: [] }, { repos: [repo] })
  const loaded = await loadPack(made.ok ? made.dir : '')
  if (!loaded.ok) throw new Error(loaded.problems.join('\n'))
  const kept = loaded.pack.stages[0]!.chunks!
  expect(kept.map(({ first, last }) => [first, last])).toEqual([[1, 9], [20, 24]])
  expect(kept.map(({ mismatch }) => mismatch?.claim)).toEqual(['Handles 2 million readings a day', undefined])
  expect(cardOf(loaded.pack).own).toBe(true)
})

test('says what is missing when there is nothing to ask about, and leaves nothing behind', async () => {
  const made = await make({ problem: 'It only lists schools.', job: null, topics: [], key_terms: [] })
  expect(made.ok ? '' : made.reason).toContain('It only lists schools.')
  expect(await readdir(packsDir)).toEqual([])
})

// The parts of a zip that a reader has to go by, around one file.
function docx(xml: string): Buffer {
  const name = 'word/document.xml'
  const data = deflateRawSync(xml)
  const local = Buffer.alloc(30)
  local.writeUInt16LE(name.length, 26)
  const listed = Buffer.alloc(46)
  listed.writeUInt16LE(8, 10)
  listed.writeUInt32LE(data.length, 20)
  listed.writeUInt16LE(name.length, 28)
  const end = Buffer.alloc(22)
  end.write('PK\x05\x06', 'latin1')
  end.writeUInt16LE(1, 10)
  end.writeUInt32LE(30 + name.length + data.length, 16)
  return Buffer.concat([local, Buffer.from(name), data, listed, Buffer.from(name), end])
}

test('reads the words of a Word file, and refuses what it cannot read', () => {
  const xml = '<w:p><w:r><w:t>R&amp;D at</w:t><w:tab/><w:t xml:space="preserve"> Harborline</w:t></w:r></w:p><w:p><w:del><w:delText>old</w:delText></w:del><w:t>Tidewatch</w:t></w:p>'
  expect(readSource('cv.docx', docx(xml))).toEqual({ name: 'cv.docx', text: 'R&D at\t Harborline\nTidewatch' })
  expect(() => readSource('cv.docx', Buffer.from('not a zip'))).toThrow('Save it again as .docx')
  expect(() => readSource('cv.doc', Buffer.from('x'))).toThrow('Use a PDF')
})

test('refuses a PDF that cannot be used, or is far too long, before it is sent anywhere', () => {
  const pdf = (inside: string | Buffer) => Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.from(inside), Buffer.from('\nstartxref\n9\n%%EOF')])
  const pages = (count: number) => `<< /Type /Pages /Count ${count} /Kids [ 3 0 R ] >>`
  const packed = (text: string) => Buffer.concat([Buffer.from('<< /Type /ObjStm /Filter /FlateDecode >>\nstream\n'), deflateSync(text), Buffer.from('\nendstream')])
  expect(readSource('cv.pdf', pdf(pages(2)))).toHaveProperty('pdf')
  expect(() => readSource('cv.pdf', pdf(pages(300)))).toThrow('300 pages')
  expect(() => readSource('cv.pdf', pdf(packed(pages(300))))).toThrow('300 pages')
  expect(() => readSource('cv.pdf', pdf('trailer << /Encrypt 7 0 R >>'))).toThrow('protected')
  expect(() => readSource('cv.pdf', Buffer.from('%PDF-1.7\n<< /Type'))).toThrow('missing')
})
