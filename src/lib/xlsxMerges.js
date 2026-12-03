// Merged cells in an .xlsx (e.g. one "Company Name" cell spanning a whole table's rows).
// The spreadsheet reader leaves every cell but the first one of a merge empty, so we read the merge
// ranges straight from the file and copy the value down/across. Works in browsers and Node 18+.

async function inflateRaw(bytes) {
  const ds = new DecompressionStream('deflate-raw')
  const stream = new Blob([bytes]).stream().pipeThrough(ds)
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/** Minimal zip reader: returns { [path]: Uint8Array } for the requested paths (or a filter fn). */
async function unzip(buf, want) {
  const u8 = new Uint8Array(buf)
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength)
  let eocd = -1
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) return {}
  const count = dv.getUint16(eocd + 10, true)
  let p = dv.getUint32(eocd + 16, true)
  const dec = new TextDecoder()
  const out = {}
  for (let n = 0; n < count && dv.getUint32(p, true) === 0x02014b50; n++) {
    const method = dv.getUint16(p + 10, true)
    const csize = dv.getUint32(p + 20, true)
    const nameLen = dv.getUint16(p + 28, true)
    const extraLen = dv.getUint16(p + 30, true)
    const commentLen = dv.getUint16(p + 32, true)
    const local = dv.getUint32(p + 42, true)
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nameLen))
    p += 46 + nameLen + extraLen + commentLen
    if (!want(name)) continue
    const lName = dv.getUint16(local + 26, true)
    const lExtra = dv.getUint16(local + 28, true)
    const data = u8.subarray(local + 30 + lName + lExtra, local + 30 + lName + lExtra + csize)
    out[name] = method === 0 ? data : method === 8 ? await inflateRaw(data) : null
  }
  return out
}

const colNum = (letters) => [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0)
const cellRC = (ref) => {
  const m = ref.match(/^([A-Z]+)(\d+)$/)
  return m ? { r: +m[2] - 1, c: colNum(m[1]) - 1 } : null
}
const attr = (tag, name) => (tag.match(new RegExp(`\\b${name}="([^"]*)"`)) || [])[1]

/** { sheetName: [{ r1, c1, r2, c2 }] } (0-based, inclusive). Empty object if anything goes wrong. */
export async function readMerges(arrayBuffer) {
  try {
    const files = await unzip(arrayBuffer, (n) => n === 'xl/workbook.xml' || n === 'xl/_rels/workbook.xml.rels' || /^xl\/worksheets\/[^/]+\.xml$/.test(n))
    const dec = new TextDecoder()
    const text = (n) => (files[n] ? dec.decode(files[n]) : '')
    const rels = {}
    for (const tag of text('xl/_rels/workbook.xml.rels').match(/<Relationship\b[^>]*>/g) || []) {
      const target = attr(tag, 'Target') || ''
      rels[attr(tag, 'Id')] = target.startsWith('/') ? target.slice(1) : `xl/${target}`
    }
    const out = {}
    for (const tag of text('xl/workbook.xml').match(/<sheet\b[^>]*>/g) || []) {
      const name = (attr(tag, 'name') || '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
      const path = rels[attr(tag, 'r:id')]
      const xml = text(path)
      const ranges = []
      for (const m of xml.matchAll(/<mergeCell\b[^>]*\bref="([A-Z]+\d+):([A-Z]+\d+)"/g)) {
        const a = cellRC(m[1]); const b = cellRC(m[2])
        if (a && b) ranges.push({ r1: a.r, c1: a.c, r2: b.r, c2: b.c })
      }
      if (ranges.length) out[name] = ranges
    }
    return out
  } catch {
    return {}
  }
}

/** Copy each merged cell's value into the empty cells of its range (mutates sheets[].data). */
export function fillMerged(sheets, merges) {
  for (const s of sheets) {
    for (const { r1, c1, r2, c2 } of merges[s.sheet] || []) {
      const v = s.data[r1]?.[c1]
      if (v === null || v === undefined || v === '') continue
      for (let r = r1; r <= r2; r++) {
        if (!s.data[r]) continue
        for (let c = c1; c <= c2; c++) {
          if (s.data[r][c] === null || s.data[r][c] === undefined || s.data[r][c] === '') s.data[r][c] = v
        }
      }
    }
  }
  return sheets
}

const xmlText = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")

/**
 * Text boxes / shapes drawn on each sheet (e.g. a circle with "32" next to a block of rows = table 32).
 * { sheetName: [{ r1, r2, c1, text }] } with 0-based rows the shape spans. Empty object if anything goes wrong.
 */
export async function readShapes(arrayBuffer) {
  try {
    const files = await unzip(arrayBuffer, (n) => n === 'xl/workbook.xml' || n === 'xl/_rels/workbook.xml.rels' ||
      /^xl\/worksheets\/_rels\/[^/]+\.rels$/.test(n) || /^xl\/drawings\/[^/]+\.xml$/.test(n))
    const dec = new TextDecoder()
    const text = (n) => (files[n] ? dec.decode(files[n]) : '')
    const rels = {}
    for (const tag of text('xl/_rels/workbook.xml.rels').match(/<Relationship\b[^>]*>/g) || []) {
      const target = attr(tag, 'Target') || ''
      rels[attr(tag, 'Id')] = target.startsWith('/') ? target.slice(1) : `xl/${target}`
    }
    const out = {}
    for (const tag of text('xl/workbook.xml').match(/<sheet\b[^>]*>/g) || []) {
      const name = xmlText(attr(tag, 'name') || '')
      const sheetPath = rels[attr(tag, 'r:id')] || ''
      const relPath = sheetPath.replace(/worksheets\/([^/]+)$/, 'worksheets/_rels/$1.rels')
      const drawingTag = (text(relPath).match(/<Relationship\b[^>]*>/g) || []).find((t) => /\/drawing"/.test(t))
      if (!drawingTag) continue
      const target = attr(drawingTag, 'Target') || ''
      const drawingPath = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\.\//, '')}`
      const xml = text(drawingPath)
      const shapes = []
      for (const m of xml.matchAll(/<xdr:(twoCellAnchor|oneCellAnchor)\b[^>]*>([\s\S]*?)<\/xdr:\1>/g)) {
        const body = m[2]
        const from = body.match(/<xdr:from>\s*<xdr:col>(\d+)<\/xdr:col>[\s\S]*?<xdr:row>(\d+)<\/xdr:row>/)
        const to = body.match(/<xdr:to>\s*<xdr:col>\d+<\/xdr:col>[\s\S]*?<xdr:row>(\d+)<\/xdr:row>/)
        const t = [...body.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((x) => xmlText(x[1])).join('').trim()
        if (from && t) shapes.push({ c1: +from[1], r1: +from[2], r2: to ? +to[1] : +from[2], text: t })
      }
      if (shapes.length) out[name] = shapes
    }
    return out
  } catch {
    return {}
  }
}
