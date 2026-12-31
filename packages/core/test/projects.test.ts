import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { deflateRawSync } from 'node:zlib'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { cardOf, loadPack, makeFromProjects, readSource, type Models } from '../src/index.ts'

let packsDir: string
beforeEach(async () => void (packsDir = await mkdtemp(join(tmpdir(), 'hotseat-projects-'))))
afterEach(() => rm(packsDir, { recursive: true, force: true }))

const RESUME = 'Maya Okonjo, 555 0142\nTidewatch: a flood warning site\n- Handles 2 million readings a day\n  with sub-second dashboards'

const claim = (quote: string) => ({ file: 'cv.md', quote, doubt: 'Measured how?', asks: ['Where do they go?', 'How do you know?', 'What breaks first?'], knows: 'How it was timed.', hollow: 'Repeats the number.' })
const topic = (name: string, ...quotes: string[]) => ({ name, says: 'A site.', claims: quotes.map(claim), say: `Walk me through ${name}.`, last: "What still isn't good?" })

const make = (reply: object) =>
  makeFromProjects({
    request: { resume: readSource('cv.md', Buffer.from(RESUME)), others: [], posting: '', project: '', minutes: 30, depth: 'both' },
    models: { json: async () => reply } as unknown as Models,
    packsDir,
    signal: new AbortController().signal,
  })

test('asks only about claims that are in the files', async () => {
  const topics = [topic('Tidewatch', 'Handles 2 million readings a day with sub-second dashboards', 'Runs on nine hundred servers'), topic('Moonshot', 'Beat every rival')]
  const made = await make({ problem: null, job: null, topics, key_terms: ['Tidewatch'] })
  const loaded = await loadPack(made.ok ? made.dir : '')
  if (!loaded.ok) throw new Error(loaded.problems.join('\n'))
  expect(cardOf(loaded.pack)).toMatchObject({ type: 'behavioral', projects: true, minutes: 30 })
  expect(loaded.pack.stages.map(({ title }) => title)).toEqual(['Tidewatch'])
  expect(JSON.stringify(loaded.pack)).toContain('sub-second dashboards')
  expect(JSON.stringify(loaded.pack)).not.toMatch(/nine hundred|rival/)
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
