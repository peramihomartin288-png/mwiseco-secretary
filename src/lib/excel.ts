import * as XLSX from 'xlsx'

export type ParsedStudent = {
  key: string
  student_number: string
  student_name: string
  sex: string
  subjects: Record<string, string>
  points: string
  division: string
}

export function downloadExcelTemplate(headers: string[], sample: string[], filename: string) {
  const ws = XLSX.utils.aoa_to_sheet([headers, sample])
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Template')
  XLSX.writeFile(wb, filename)
}

export async function readExcelRows(file: File): Promise<any[][]> {
  const buffer = await file.arrayBuffer()
  const wb = XLSX.read(buffer, { type: 'array' })
  const sheet = wb.Sheets[wb.SheetNames[0]]
  return XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1, defval: '', raw: false })
}

export function gradeFromMarks(marks: number): string {
  if (marks >= 75) return 'A'
  if (marks >= 65) return 'B'
  if (marks >= 45) return 'C'
  if (marks >= 30) return 'D'
  return 'F'
}

export function generateStudentNumber(index: number, schoolNumber: string = 'S3375'): string {
  const paddedIndex = String(index + 1).padStart(4, '0')
  return `${schoolNumber}/${paddedIndex}`
}

const SUBJECT_ALIASES: Record<string, string> = {
  'h tanzania': 'HISTORY OF TANZANIA',
  'historia': 'HISTORY OF TANZANIA',
  'history': 'HISTORY',
  'bussines': 'BUSINESS STUDIES',
  'business': 'BUSINESS STUDIES',
  'geography': 'GEOGRAPHY',
  'jiografia': 'GEOGRAPHY',
  'kiswahili': 'KISWAHILI',
  'english': 'ENGLISH',
  'edk': 'EDK',
  'physics': 'PHYSICS',
  'chemistry': 'CHEMISTRY',
  'biology': 'BIOLOGY',
  'basic math': 'BASIC MATHEMATICS',
  'basic mathematics': 'BASIC MATHEMATICS',
  'hisabati': 'BASIC MATHEMATICS',
  'civics': 'CIVICS',
  'uraia': 'CIVICS',
}

function normalizeSubject(header: string): string | null {
  const h = header.toLowerCase().trim().replace(/[^a-z ]/g, '')
  if (!h) return null
  for (const key of Object.keys(SUBJECT_ALIASES)) {
    if (h.includes(key)) return SUBJECT_ALIASES[key]
  }
  return null
}

function calculateDivision(pointsArr: number[]): string {
  if (pointsArr.length < 7) return '0'
  const total = pointsArr.slice(0, 7).reduce((a, b) => a + b, 0)
  if (total <= 17) return 'I'
  if (total <= 21) return 'II'
  if (total <= 25) return 'III'
  if (total <= 33) return 'IV'
  return '0'
}

export function parseResultsWorkbook(rows: any[][]): ParsedStudent[] {
  if (!rows.length) return []

  let headerIndex = -1
  let nameColIndex = -1
  let sexColIndex = -1
  let numberColIndex = -1
  let subjectsFound = false
  const subjectCols: { index: number; subject: string }[] = []

  // Tafuta vichwa kwenye mistari 100 ya kwanza
  for (let i = 0; i < Math.min(rows.length, 100); i++) {
    const row = rows[i] || []
    let tempName = -1, tempSex = -1
    const tempSubjects: { index: number; subject: string }[] = []

    for (let j = 0; j < row.length; j++) {
      const val = String(row[j] || '').trim().toLowerCase()
      
      // Kubali "student name", "name", "jina", au "mwanafunzi"
      if (val.includes('name') || val.includes('jina') || val.includes('mwanafunzi')) tempName = j
      
      // Kubali "sex", "gender", "jinsia"
      if (val.includes('sex') || val.includes('gender') || val.includes('jinsia')) tempSex = j
      
      // Kubali "student no", "namba", "exam number"
      if (val.includes('student no') || val.includes('student number') || val.includes('exam number') || val.includes('namba')) numberColIndex = j

      const subj = normalizeSubject(val)
      if (subj) tempSubjects.push({ index: j, subject: subj })
    }

    if (tempName !== -1 && tempSex !== -1 && tempSubjects.length >= 2) {
      headerIndex = i
      nameColIndex = tempName
      sexColIndex = tempSex
      subjectCols.push(...tempSubjects)
      subjectsFound = true
      break
    }
  }

  if (headerIndex === -1 || !subjectsFound) {
    throw new Error('Haikuweza kutambua vichwa vya Excel. Hakikisha kuna column ya Jina, Jinsia na angalau masomo 2.')
  }

  const students = new Map<string, ParsedStudent>()
  let counter = 0

  for (let i = headerIndex + 1; i < rows.length; i++) {
    const row = rows[i] || []
    const name = String(row[nameColIndex] || '').trim()
    
    if (!name) continue
    if (/^(jumla|total|average|wastani|division|kidato|form|mwaka|year|school|shule|rahimu)/i.test(name)) continue

    const sexRaw = String(row[sexColIndex] || '').trim().toUpperCase()
    const sex = sexRaw.startsWith('M') ? 'M' : sexRaw.startsWith('F') ? 'F' : ''
    if (!sex) continue

    const subjects: Record<string, string> = {}
    let subjectCount = 0

    for (const { index, subject } of subjectCols) {
      const raw = String(row[index] || '').trim()
      if (!raw) continue
      
      const num = Number(raw.replace(/[^0-9.]/g, ''))
      if (!Number.isFinite(num) || num < 0 || num > 100) continue

      const grade = gradeFromMarks(num)
      if (!subjects[subject!]) {
        subjects[subject!] = `${grade} | ${num}`
        subjectCount++
      }
    }

    if (!subjectCount) continue

    const existingNumber = numberColIndex !== -1 ? String(row[numberColIndex] || '').trim() : ''
    const finalNumber = existingNumber && !/^\d+$/.test(existingNumber) 
      ? existingNumber 
      : generateStudentNumber(counter)

    const key = finalNumber.toUpperCase() + '-' + counter

    const grades = Object.values(subjects).map(v => v.split(' | ')[0])
    const pointsArr = grades.map(g => ({ A: 1, B: 2, C: 3, D: 4, F: 5 }[g] ?? 5))
    pointsArr.sort((a, b) => a - b)
    
    const best7 = pointsArr.slice(0, 7)
    const points = best7.length === 7 ? best7.reduce((a, b) => a + b, 0).toString() : '--'
    
    const division = pointsArr.length >= 7 ? calculateDivision(pointsArr) : '0'

    students.set(key, {
      key,
      student_number: finalNumber,
      student_name: name,
      sex,
      subjects,
      points,
      division,
    })
    counter++
  }

  return Array.from(students.values())
}
