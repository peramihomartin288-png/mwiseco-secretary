import * as fs from 'fs'
import * as XLSX from 'xlsx'
import { parseResultsWorkbook } from './src/lib/excel'

const filePath = './F2 MOCK TANGA RESULTS 2026  2026.xlsx'

try {
  const buf = fs.readFileSync(filePath)
  const wb = XLSX.read(buf, { type: 'buffer' })
  const sheet = wb.Sheets[wb.SheetNames[0]]
  const rows = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1, defval: '', raw: false })

  const parsed = parseResultsWorkbook(rows)
  
  let divI = 0, divII = 0, divIII = 0, divIV = 0, div0 = 0, divABS = 0, divINC = 0
  let jumlaYaAlama = 0

  for (const s of parsed) {
    if (s.division === 'I') divI++
    else if (s.division === 'II') divII++
    else if (s.division === 'III') divIII++
    else if (s.division === 'IV') divIV++
    else if (s.division === 'ABS') divABS++
    else if (s.division === 'INC') divINC++
    else div0++

    if (s.points !== '--' && s.points !== '') {
      jumlaYaAlama += Number(s.points)
    }
  }

  console.log("=== MUHTASARI WA MATOKEO (F2 MOCK TANGA 2026) ===")
  console.log(`Jumla ya Wanafunzi: ${parsed.length}`)
  console.log("----------------------------------------")
  console.log(`Division I   : ${divI}`)
  console.log(`Division II  : ${divII}`)
  console.log(`Division III : ${divIII}`)
  console.log(`Division IV  : ${divIV}`)
  console.log(`Division 0   : ${div0}`)
  console.log(`ABS (Hayupo) : ${divABS}`)
  console.log(`INC (Hajakamilisha) : ${divINC}`)
  console.log("----------------------------------------")
  
  if (parsed.length > 0) {
    console.log(`Wastani wa Points: ${(jumlaYaAlama / parsed.length).toFixed(2)}`)
  }

} catch (err) {
  console.error("Error:", err)
}
