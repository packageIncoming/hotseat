// LeetCode's problem texts are HTML. The screen and the models both want Markdown.

const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', le: '≤', ge: '≥', ne: '≠', times: '×', minus: '-',
  ndash: '-', mdash: '-', hellip: '...', lsquo: "'", rsquo: "'", ldquo: '"', rdquo: '"', middot: '·', rarr: '→',
  larr: '←', infin: '∞', sum: '∑', lfloor: '⌊', rfloor: '⌋', lceil: '⌈', rceil: '⌉', oplus: '⊕', pi: 'π', theta: 'θ',
}
const UNSEEN = new Set(['script', 'style', 'iframe', 'svg', 'noscript', 'template'])
export const PICTURE = '(There is a picture here on LeetCode.)'
const MARKS: Record<string, string> = { strong: '**', b: '**', em: '*', i: '*' }

export function toMarkdown(html: string): string {
  let out = ''
  // How deep it is in each kind of thing that changes how the text inside is written.
  let pre = 0
  let code = 0
  let unseen = 0
  const lists: { count: number | null }[] = []
  const marks: string[] = []

  const block = () => {
    if (!pre) out = `${out.trimEnd()}\n\n`
  }

  function tag(name: string, closing: boolean) {
    if (UNSEEN.has(name)) unseen = Math.max(0, unseen + (closing ? -1 : 1))
    else if (unseen) return
    else if (name === 'pre') {
      if (closing && pre === 1) out = `${out.trimEnd()}\n\`\`\`\n\n`
      else if (!closing && !pre) out = `${out.trimEnd()}\n\n\`\`\`text\n`
      pre = Math.max(0, pre + (closing ? -1 : 1))
    } else if (name === 'sup') out += closing ? '' : '^'
    else if (name === 'br') out += '\n'
    // The rest is only how it looks, which plain text doesn't have.
    else if (pre) return
    else if (name === 'code') {
      if (closing ? code === 1 : code === 0) out += '`'
      code = Math.max(0, code + (closing ? -1 : 1))
    } else if (MARKS[name] && !code) mark(MARKS[name], closing)
    else if (name === 'ul' || name === 'ol') {
      if (closing) lists.pop()
      if (!lists.length) block()
      if (!closing) lists.push({ count: name === 'ol' ? 0 : null })
    } else if (name === 'li' && !closing) {
      const list = lists.at(-1)
      const bullet = list?.count == null ? '-' : `${++list.count}.`
      out = `${out.trimEnd()}\n${'   '.repeat(Math.max(0, lists.length - 1))}${bullet} `
    } else if (name === 'img') {
      block()
      out += PICTURE
      block()
    } else if (/^h\d$/.test(name)) {
      block()
      if (!closing) out += '### '
    } else if (name === 'td' || name === 'th') out += closing ? ' | ' : ''
    else if (name === 'tr') out = `${out.trimEnd()}\n\n`
    // A paragraph inside a list item stays on its line.
    else if (['p', 'div', 'table', 'blockquote', 'hr'].includes(name) && !lists.length) block()
  }

  // Markdown doesn't take a space right inside a mark, and an empty one shows as stars.
  function mark(sign: string, closing: boolean) {
    if (!closing) {
      marks.push(sign)
      out += sign
    } else if (marks.at(-1) === sign) {
      marks.pop()
      const inside = /\s*$/.exec(out)![0]
      out = out.slice(0, out.length - inside.length)
      out = out.endsWith(sign) ? out.slice(0, -sign.length) + inside : out + sign + inside
    }
  }

  for (const [piece, slash, name] of html.matchAll(/<!--.*?-->|<(\/?)([a-z][a-z0-9]*)\b[^>]*>|[^<]+|</gis)) {
    if (name) tag(name.toLowerCase(), slash === '/')
    else if (piece.startsWith('<!--') || unseen) continue
    else {
      const words = plain(piece)
      if (pre || code) out += out.endsWith('```text\n') ? words.replace(/^\n+/, '') : words
      else {
        const joined = words.replace(/\s+/g, ' ').replace(/[\\*_`[\]<]/g, '\\$&')
        out += /(^|\s)$/.test(out) ? joined.trimStart() : joined
      }
    }
  }
  return out.replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim()
}

const plain = (text: string) =>
  text.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (whole, decimal, hex, name) => {
    if (name) return ENTITIES[name] ?? whole
    const point = decimal ? Number(decimal) : parseInt(hex, 16)
    return point <= 0x10ffff ? String.fromCodePoint(point) : whole
  })
