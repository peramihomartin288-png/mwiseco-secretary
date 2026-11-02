const encoder = new TextEncoder()
const decoder = new TextDecoder()

function crc32(bytes: Uint8Array) {
  let crc = -1
  for (const byte of bytes) {
    crc ^= byte
    for (let j = 0; j < 8; j++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
  }
  return (crc ^ -1) >>> 0
}
function u16(view: DataView, offset: number) { return view.getUint16(offset, true) }
function u32(view: DataView, offset: number) { return view.getUint32(offset, true) }
function join(parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let offset = 0
  for (const part of parts) { out.set(part, offset); offset += part.length }
  return out
}
function xmlEscape(value: unknown) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
}
function columnName(index: number) {
  let name = ''
  while (index >= 0) { name = String.fromCharCode(index % 26 + 65) + name; index = Math.floor(index / 26) - 1 }
  return name
}

function makeZip(files: Record<string, string>) {
  const local: Uint8Array[] = []
  const central: Uint8Array[] = []
  let offset = 0
  for (const [name, content] of Object.entries(files)) {
    const n = encoder.encode(name), data = encoder.encode(content), crc = crc32(data)
    const header = new Uint8Array(30 + n.length), hv = new DataView(header.buffer)
    hv.setUint32(0, 0x04034b50, true); hv.setUint16(4, 20, true); hv.setUint16(6, 0, true)
    hv.setUint16(8, 0, true); hv.setUint32(14, crc, true); hv.setUint32(18, data.length, true); hv.setUint32(22, data.length, true); hv.setUint16(26, n.length, true)
    header.set(n, 30); local.push(header, data)
    const c = new Uint8Array(46 + n.length), cv = new DataView(c.buffer)
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true)
    cv.setUint16(8, 0, true); cv.setUint16(10, 0, true); cv.setUint32(16, crc, true)
    cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true); cv.setUint16(28, n.length, true); cv.setUint32(42, offset, true)
    c.set(n, 46); central.push(c); offset += header.length + data.length
  }
  const centralBytes = join(central), localBytes = join(local)
  const end = new Uint8Array(22), ev = new DataView(end.buffer)
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, central.length, true); ev.setUint16(10, central.length, true)
  ev.setUint32(12, centralBytes.length, true); ev.setUint32(16, localBytes.length, true)
  return join([localBytes, centralBytes, end])
}

export function downloadExcelTemplate(headers: string[], sample: string[], filename: string) {
  const rows = [headers, sample]
  const sheetRows = rows.map((row, ri) => {
    const cells = row.map((value, ci) => `<c r="${columnName(ci)}${ri + 1}" t="inlineStr"><is><t>${xmlEscape(value)}</t></is></c>`).join('')
    return `<row r="${ri + 1}">${cells}</row>`
  }).join('')
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows}</sheetData></worksheet>`
  const files: Record<string, string> = {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Matokeo" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml': sheet
  }
  const blob = new Blob([makeZip(files)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const url = URL.createObjectURL(blob), a = document.createElement('a')
  a.href = url; a.download = filename; a.click(); URL.revokeObjectURL(url)
}

async function unzipXlsx(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer), view = new DataView(buffer)
  let eocd = -1
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65558); i--) {
    if (u32(view, i) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) throw new Error('Faili hili si Excel XLSX halali.')
  const count = u16(view, eocd + 10), start = u32(view, eocd + 16)
  const files: Record<string, string> = {}
  let offset = start
  for (let i = 0; i < count; i++) {
    if (u32(view, offset) !== 0x02014b50) throw new Error('Muundo wa Excel haujasomeka.')
    const method = u16(view, offset + 10), compressed = u32(view, offset + 20)
    const nameLen = u16(view, offset + 28), extraLen = u16(view, offset + 30), commentLen = u16(view, offset + 32)
    const localOffset = u32(view, offset + 42)
    const name = decoder.decode(bytes.slice(offset + 46, offset + 46 + nameLen))
    const localName = u16(view, localOffset + 26), localExtra = u16(view, localOffset + 28)
    const dataStart = localOffset + 30 + localName + localExtra
    let data = bytes.slice(dataStart, dataStart + compressed)
    if (method === 8) {
      if (typeof DecompressionStream === 'undefined') throw new Error('Kivinjari hiki hakiwezi kufungua Excel iliyobanwa. Tumia Chrome iliyosasishwa.')
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw' as CompressionFormat))
      data = new Uint8Array(await new Response(stream).arrayBuffer())
    } else if (method !== 0) throw new Error('Aina ya Excel compression haitumiki.')
    files[name] = decoder.decode(data)
    offset += 46 + nameLen + extraLen + commentLen
  }
  return files
}

function parseXml(source: string) {
  const doc = new DOMParser().parseFromString(source, 'application/xml')
  if (doc.querySelector('parsererror')) throw new Error('Excel ina XML isiyosomeka.')
  return doc
}
function cellColumn(reference: string) {
  const letters = reference.replace(/[0-9]/g, '')
  let n = 0
  for (const char of letters) n = n * 26 + char.charCodeAt(0) - 64
  return n - 1
}

export async function readExcelRows(file: File): Promise<Record<string, string>[]> {
  const files = await unzipXlsx(await file.arrayBuffer())
  const workbook = files['xl/workbook.xml']
  const rels = files['xl/_rels/workbook.xml.rels']
  if (!workbook || !rels) throw new Error('Excel haina workbook inayotambulika.')
  const wb = parseXml(workbook), relDoc = parseXml(rels)
  const sheet = wb.getElementsByTagName('sheet')[0]
  if (!sheet) throw new Error('Excel haina sheet ya matokeo.')
  const relationId = sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || sheet.getAttribute('r:id')
  const relation = Array.from(relDoc.getElementsByTagName('Relationship')).find(x => x.getAttribute('Id') === relationId)
  if (!relation) throw new Error('Sheet ya kwanza haijapatikana.')
  const target = relation.getAttribute('Target') || 'worksheets/sheet1.xml'
  const sheetPath = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`
  const sheetXml = files[sheetPath] || files['xl/worksheets/sheet1.xml']
  if (!sheetXml) throw new Error('Data za sheet hazijapatikana.')
  const shared = files['xl/sharedStrings.xml'] ? Array.from(parseXml(files['xl/sharedStrings.xml']).getElementsByTagName('si')).map(si => Array.from(si.getElementsByTagName('t')).map(t => t.textContent || '').join('')) : []
  const doc = parseXml(sheetXml)
  const rows = Array.from(doc.getElementsByTagName('row')).map(row => {
    const values: string[] = []
    Array.from(row.getElementsByTagName('c')).forEach(cell => {
      const ref = cell.getAttribute('r') || 'A1', col = cellColumn(ref)
      const type = cell.getAttribute('t'), v = cell.getElementsByTagName('v')[0]?.textContent || ''
      let value = v
      if (type === 's') value = shared[Number(v)] || ''
      else if (type === 'inlineStr') value = Array.from(cell.getElementsByTagName('t')).map(t => t.textContent || '').join('')
      else if (type === 'b') value = v === '1' ? 'TRUE' : 'FALSE'
      else if (type === 'e') value = ''
      values[col] = value
    })
    return values
  }).filter(row => row.some(value => String(value || '').trim()))
  if (rows.length < 2) throw new Error('Excel haina mistari ya matokeo.')
  // Tafuta mstari wa vichwa hata kama kuna kichwa cha shule/mtihani juu yake.
  const normalize = (value: unknown) => String(value ?? '').trim().toLowerCase().replace(/[._]/g, '').replace(/\\s+/g, ' ')
  const headerIndex = rows.findIndex(row => {
    const cells = row.map(normalize)
    return cells.includes('student name') && (cells.includes('student no') || cells.includes('student number'))
  })
  const start = headerIndex >= 0 ? headerIndex : 0
  const headers = rows[start].map(x => normalize(x))
  const counts: Record<string, number> = {}
  const keys = headers.map((header, index) => {
    if (!header) return `column_${index + 1}`
    counts[header] = (counts[header] || 0) + 1
    return counts[header] === 1 ? header : `${header}__${counts[header]}`
  })
  return rows.slice(start + 1).map(row => Object.fromEntries(keys.map((key, index) => [key, String(row[index] ?? '').trim()])))
    .filter(row => Object.values(row).some(value => value !== ''))
}
