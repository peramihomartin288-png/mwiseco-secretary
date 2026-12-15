import * as XLSX from 'xlsx'

export type ParsedStudent = {
  key: string
  student_number: string
  student_name: string
  sex: string
  subjects: Record<string, string>
  points: string
  division: string
  missing_subjects?: string[]
  missing_subjects_count?: number
  status?: 'OK' | 'ABS' | 'INC'
}

export function downloadExcelTemplate(headers: string[], sample: string[], filename: string) {
  const ws = XLSX.utils.aoa_to_sheet([headers, sample])
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Template')
  XLSX.writeFile(wb, filename)
}

export async function readExcelRows(file: File): Promise<any[][]> {
  const buffer = await file.arrayBuffer()
  const wb = XLSX.read(buffer, { type: 'array', cellDates: false })

  // Excel files may contain a cover/summary sheet before the actual marks sheet.
  // Test every worksheet and select the one that the results parser can read,
  // preferring the sheet with the largest number of detected students.
  const candidates: { rows: any[][]; students: number; subjects: number; index: number }[] = []

  wb.SheetNames.forEach((sheetName, index) => {
    const sheet = wb.Sheets[sheetName]
    if (!sheet) return

    const rows = XLSX.utils.sheet_to_json<any[]>(sheet, {
      header: 1,
      defval: '',
      raw: false,
      blankrows: false,
    })
    if (!rows.length) return

    try {
      const parsed = parseResultsWorkbook(rows)
      if (parsed.length) {
        const subjects = Math.max(0, ...parsed.map(student => Object.keys(student.subjects || {}).length))
        candidates.push({ rows, students: parsed.length, subjects, index })
      }
    } catch {
      // This worksheet is not a valid results sheet; inspect the next one.
    }
  })

  if (candidates.length) {
    candidates.sort((a, b) =>
      b.students - a.students ||
      b.subjects - a.subjects ||
      a.index - b.index
    )
    return candidates[0].rows
  }

  // Preserve the original parser error for workbooks with no recognizable sheet.
  const firstSheet = wb.SheetNames[0]
  if (!firstSheet || !wb.Sheets[firstSheet]) return []
  return XLSX.utils.sheet_to_json<any[]>(wb.Sheets[firstSheet], {
    header: 1,
    defval: '',
    raw: false,
    blankrows: false,
  })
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
  'h. tanzania': 'HISTORY OF TANZANIA',
  'historia ya tanzania': 'HISTORIA YA TANZANIA NA MAADILI',
  'history of tanzania': 'HISTORIA YA TANZANIA NA MAADILI',
  'hist ma': 'HISTORIA YA TANZANIA NA MAADILI',
  'histma': 'HISTORIA YA TANZANIA NA MAADILI',
  'history of tanzania and moral education': 'HISTORIA YA TANZANIA NA MAADILI',
  'historia': 'HISTORY',
  'historia ya kawaida': 'HISTORY',
  'history': 'HISTORY',
  'bussines st': 'BUSINESS STUDIES',
  'business st': 'BUSINESS STUDIES',
  'bussines': 'BUSINESS STUDIES',
  'business': 'BUSINESS STUDIES',
  'biashara': 'BUSINESS STUDIES',
  'geography': 'GEOGRAPHY',
  'jiografia': 'GEOGRAPHY',
  'kiswahili': 'KISWAHILI',
  'english': 'ENGLISH',
  'literature in english': 'LITERATURE IN ENGLISH',
  'literature': 'LITERATURE IN ENGLISH',
  'lit in english': 'LITERATURE IN ENGLISH',
  'lit eng': 'LITERATURE IN ENGLISH',
  'lit': 'LITERATURE IN ENGLISH',
  'lt': 'LITERATURE IN ENGLISH',
  'edk': 'EDK',
  'physics': 'PHYSICS',
  'chemistry': 'CHEMISTRY',
  'biology': 'BIOLOGY',
  'basic mathematics': 'BASIC MATHEMATICS',
  'basic math': 'BASIC MATHEMATICS',
  'hisabati': 'BASIC MATHEMATICS',
  'mathematics': 'BASIC MATHEMATICS',
  'math': 'BASIC MATHEMATICS',
  'civics': 'CIVICS',
  'uraia': 'CIVICS',
}

function normalizeSubject(header: string): string | null {
  const h = header.toLowerCase().trim().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ')
  if (!h) return null

  if (SUBJECT_ALIASES[h]) return SUBJECT_ALIASES[h]

  const keys = Object.keys(SUBJECT_ALIASES).sort((a, b) => b.length - a.length)
  for (const key of keys) {
    if (h.includes(key)) return SUBJECT_ALIASES[key]
  }
  return null
}

function calculateDivision(pointsArr: number[]): string {
  if (pointsArr.length === 0) return 'ABS'
  const best7 = pointsArr.slice(0, 7)
  while (best7.length < 7) best7.push(5)
  const total = best7.reduce((a, b) => a + b, 0)
  if (total <= 17) return 'I'
  if (total <= 21) return 'II'
  if (total <= 25) return 'III'
  if (total <= 33) return 'IV'
  return '0'
}

function isMissingCell(raw: string): 'ABS' | 'INC' | 'EMPTY' | null {
  const v = raw.trim().toUpperCase()
  if (v === 'ABS' || v === 'ABSENT') return 'ABS'
  if (v === 'INC' || v === 'INCOMPLETE') return 'INC'
  if (v === '' || v === '-' || v === '--') return 'EMPTY'
  return null
}

export function parseResultsWorkbook(rows: any[][]): ParsedStudent[] {
  if (!rows.length) return []

  let headerIndex = -1
  let nameColIndex = -1
  let sexColIndex = -1
  let numberColIndex = -1
  const subjectCols: { index: number; subject: string }[] = []

  for (let i = 0; i < Math.min(rows.length, 100); i++) {
    const row = rows[i] || []
    let tempName = -1, tempSex = -1, tempNumber = -1
    const tempSubjects: { index: number; subject: string }[] = []

    for (let j = 0; j < row.length; j++) {
      const val = String(row[j] || '').trim().toLowerCase()

      if (val.includes('name') || val.includes('jina') || val.includes('mwanafunzi')) tempName = j
      if (val.includes('sex') || val.includes('gender') || val.includes('jinsia')) tempSex = j
      if (val.includes('student no') || val.includes('student number') || val.includes('exam number') || val.includes('namba')) tempNumber = j

      const subj = normalizeSubject(val)
      if (subj) tempSubjects.push({ index: j, subject: subj })
    }

    if (tempName !== -1 && tempSex !== -1 && tempSubjects.length >= 2) {
      headerIndex = i
      nameColIndex = tempName
      sexColIndex = tempSex
      numberColIndex = tempNumber
      subjectCols.push(...tempSubjects)
      break
    }
  }

  if (headerIndex === -1 || !subjectCols.length) {
    throw new Error('Haikuweza kutambua vichwa vya Excel. Hakikisha kuna column ya Jina, Jinsia na angalau masomo 2.')
  }

  const seenSubjects = new Set<string>()
  const uniqueSubjectCols = subjectCols.filter(({ subject }) => {
    if (seenSubjects.has(subject)) return false
    seenSubjects.add(subject)
    return true
  })

  const students = new Map<string, ParsedStudent>()
  const seenStudentNumbers = new Set<string>()
  let counter = 0

  for (let i = headerIndex + 1; i < rows.length; i++) {
    const row = rows[i] || []
    const name = String(row[nameColIndex] || '').trim()

    if (!name) continue
    if (/^(jumla|total|average|wastani|division|kidato|form|mwaka|year|school|shule|rahimu)/i.test(name)) continue

    const sexRaw = String(row[sexColIndex] || '').trim().toUpperCase()
    const sex = sexRaw.startsWith('M') ? 'M' : sexRaw.startsWith('F') ? 'F' : ''
    if (!sex) { const missingName = String(row[nameColIndex] || '').trim(); if (!missingName) continue; }

    const subjects: Record<string, string> = {}
    const missing_subjects: string[] = []
    let subjectCount = 0

    for (const { index, subject } of uniqueSubjectCols) {
      const raw = String(row[index] ?? '').trim()
      const missingType = isMissingCell(raw)

      if (missingType) {
        missing_subjects.push(subject)
        continue
      }

      const cleaned = raw.replace(/[^0-9.]/g, '')
      if (!cleaned) {
        missing_subjects.push(subject)
        continue
      }

      const num = Number(cleaned)
      if (!Number.isFinite(num) || num < 0 || num > 100) {
        missing_subjects.push(subject)
        continue
      }

      const grade = gradeFromMarks(num)
      subjects[subject] = `${grade} | ${num}`
      subjectCount++
    }

    const existingNumber = numberColIndex !== -1 ? String(row[numberColIndex] || '').trim() : ''
    const finalNumber = existingNumber && !/^\d+$/.test(existingNumber)
      ? existingNumber
      : generateStudentNumber(counter)

    const normalizedNumber = finalNumber.trim().toUpperCase()
    if (seenStudentNumbers.has(normalizedNumber)) {
      throw new Error('Namba ya mwanafunzi imejirudia kwenye Excel: ' + finalNumber)
    }
    seenStudentNumbers.add(normalizedNumber)
    const key = normalizedNumber + '-' + counter

    let points = '--'
    let division = '0'
    let status: 'OK' | 'ABS' | 'INC' = 'OK'

    const grades = Object.values(subjects).map(v => v.split(' | ')[0])
    const pointsArr = grades.map(g => ({ A: 1, B: 2, C: 3, D: 4, F: 5 }[g] ?? 5))
    pointsArr.sort((a, b) => a - b)

    const best7 = pointsArr.slice(0, 7)
    if (best7.length > 0) {
      while (best7.length < 7) best7.push(5)
      points = best7.reduce((a, b) => a + b, 0).toString()
    } else {
      points = '--'
    }
    
    division = calculateDivision(pointsArr)
    
    if (division === 'ABS') status = 'ABS'
    else if (division === 'INC') status = 'INC'
    else status = 'OK' 

    students.set(key, {
      key,
      student_number: finalNumber,
      student_name: name,
      sex,
      subjects,
      points,
      division,
      missing_subjects: missing_subjects.length ? missing_subjects : undefined,
      missing_subjects_count: missing_subjects.length || undefined,
      status,
    })
    counter++
  }

  return Array.from(students.values())
}
