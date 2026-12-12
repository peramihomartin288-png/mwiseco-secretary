import { useEffect, useMemo, useRef, useState } from 'react'
import * as XLSX from 'xlsx'
import AppLayout from '../components/layout/AppLayout'
import { supabase } from '../lib/supabase'
import {
  PERIODS,
  SCHOOL_DAYS,
  STREAM_LABELS,
  TIMETABLE_ACTIVITIES,
  expandAllocationStreams,
  generateSubjectFromAllocation,
  getAllocationPeriodsByStream,
  getConsecutivePeriodNumbers,
  getSubjectAbbreviation,
  seedSpecialPeriodsFromPreviousYear,
  suggestedStreamsForForm,
  validateManualTimetable,
  type TeachingAllocation,
  type TimetableSlot,
} from '../lib/timetable'

type FormRow = { id: string; name: string }
type TimetableRow = {
  id: string
  form_id: string
  academic_year: string
  stream_count: number
  streams: string[]
  status: 'draft' | 'published' | 'archived'
  created_at: string
  published_at: string | null
}
type ActiveCell = { stream: string; day: number; period: number }

const DEFAULT_YEAR = '2027'
const AFTER_CLASS_PERIOD = 11
const AFTER_CLASS_TIME = { start: null, end: null }
const cellKey = (stream: string, day: number, period: number) => stream + '::' + day + '::' + period
const streamSort = (a: string, b: string) => STREAM_LABELS.indexOf(a) - STREAM_LABELS.indexOf(b)

function formatError(error: unknown, fallback: string) {
  if (error && typeof error === 'object' && 'message' in error) return String((error as { message: unknown }).message)
  return fallback
}

function slotFromRow(slot: TimetableSlot): TimetableSlot {
  return { ...slot, slot_type: slot.slot_type || 'lesson', activity_name: slot.activity_name || null }
}

type ImportedExcelForm = {
  formKey: string
  sheetName: string
  sourceYear: string
  streams: string[]
  slots: TimetableSlot[]
  doublePeriodPairs: Array<[number, number]>
  freeCellCount: number
  lessonCount: number
  activityCount: number
}
type ExcelImportPreview = {
  fileName: string
  sourceYear: string
  forms: ImportedExcelForm[]
}

function normalizeFormLookup(value: string): string {
  const normalized = value.toLowerCase().replace(/[^a-z0-9]/g, '')
  if (normalized.includes('form1') || normalized.includes('formone') || normalized.includes('kidatochakwanza')) return 'form1'
  if (normalized.includes('form2') || normalized.includes('formtwo') || normalized.includes('kidatochapili')) return 'form2'
  if (normalized.includes('form3') || normalized.includes('formthree') || normalized.includes('kidatochatatu')) return 'form3'
  if (normalized.includes('form4') || normalized.includes('formfour') || normalized.includes('kidatoch nne') || normalized.includes('kidatochanne')) return 'form4'
  return ''
}

function parseExcelStreamLabels(value: string): string[] {
  const match = value.toUpperCase().trim().match(/([A-J](?:\s*[,/&]\s*[A-J])*)\s*$/)
  if (!match) return []
  return [...new Set(match[1].split(/[,/&]/).map(item => item.trim()).filter(item => STREAM_LABELS.includes(item)))].sort(streamSort)
}

function isExcelActivityLabel(value: string): boolean {
  const normalized = value.toUpperCase().replace(/[._]/g, ' ').replace(/\s+/g, ' ').trim()
  return [
    'FREE', 'WEEKLY TEST', 'WEEKLY EXAM', 'RELIGION', 'DEBATE', 'DIBATE',
    'DISCUSSION', 'MASJID', 'MASJD', 'MOSQUE', 'BIOLOGY PRACTICAL',
    'CONSULTATION', 'STUDY PERIOD', 'ENVIRONMENTAL', 'CLEANLINESS',
    'CLEANESS', 'CLUB', 'EXHIBITION', 'TALENT', 'GAMES', 'SPORT',
  ].some(term => normalized.includes(term))
}

function parseExcelTimetableSheet(sheetName: string, sheet: XLSX.WorkSheet): ImportedExcelForm | null {
  const reference = sheet['!ref']
  if (!reference) return null
  let range: XLSX.Range
  try {
    range = XLSX.utils.decode_range(reference)
  } catch {
    throw new Error('Eneo la worksheet halisomeki kama Excel halali.')
  }
  if (
    !Number.isInteger(range.s.r) || !Number.isInteger(range.s.c) ||
    !Number.isInteger(range.e.r) || !Number.isInteger(range.e.c) ||
    range.s.r < 0 || range.s.c < 0 || range.e.r < range.s.r || range.e.c < range.s.c
  ) {
    throw new Error('Mpangilio wa seli za worksheet si sahihi.')
  }
  const cellText = (row: number, column: number): string => {
    const cell = sheet[XLSX.utils.encode_cell({ r: row, c: column })]
    if (!cell) return ''
    const value = cell.w ?? cell.v
    return value == null ? '' : String(value).trim()
  }
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '' }) as unknown[][]
  let headerRow = -1
  for (let row = range.s.r; row <= range.e.r; row++) {
    if (cellText(row, 1).toUpperCase() === 'CLASS') {
      headerRow = row
      break
    }
  }
  if (headerRow < 0) return null

  const headerText = rows.slice(0, headerRow + 1).flat().map(String).join(' ') + ' ' + sheetName
  const formKey = normalizeFormLookup(headerText)
  if (!formKey) return null

  type MergeCell = { value: string; key: string }
  const mergeMap = new Map<string, MergeCell>()
  const merges = (sheet['!merges'] || []) as Array<{ s: { r: number; c: number }; e: { r: number; c: number } }>
  for (const merge of merges) {
    const value = cellText(merge.s.r, merge.s.c)
    if (!value) continue
    const key = 'merge:' + merge.s.r + ':' + merge.s.c + ':' + merge.e.r + ':' + merge.e.c
    for (let row = merge.s.r; row <= merge.e.r; row++) {
      for (let column = merge.s.c; column <= merge.e.c; column++) {
        mergeMap.set(row + ':' + column, { value, key })
      }
    }
  }
  const mergedOrCellText = (row: number, column: number) =>
    mergeMap.get(row + ':' + column)?.value || cellText(row, column)

  const resolveDayStart = (row: number): number => {
    const value = cellText(row, 0).toUpperCase().trim()
    if (value.startsWith('MON')) return 1
    if (value.startsWith('TUE')) return 2
    if (value.startsWith('WED')) return 3
    if (value.startsWith('THU')) return 4
    if (value.startsWith('FRI')) return 5
    if (value !== 'M' && value !== 'T' && value !== 'W' && value !== 'F') return 0
    if (value === 'M') return 1
    if (value === 'W') return 3
    if (value === 'F') return 5
    for (let nextRow = row + 1; nextRow <= Math.min(range.e.r, row + 4); nextRow++) {
      const next = cellText(nextRow, 0).toUpperCase().trim()
      if (!next) continue
      if (next === 'H' || next.startsWith('THU')) return 4
      if (next === 'U' || next.startsWith('TUE')) return 2
      break
    }
    return 2
  }

  const rowInfo: Array<{ row: number; day: number; streams: string[] }> = []
  let currentDay = 0
  for (let row = headerRow + 1; row <= range.e.r; row++) {
    const dayStart = resolveDayStart(row)
    if (dayStart) currentDay = dayStart
    const streams = parseExcelStreamLabels(cellText(row, 1))
    if (currentDay && streams.length) rowInfo.push({ row, day: currentDay, streams })
  }
  if (!rowInfo.length) return null

  const markerColumns = new Set<number>()
  for (let column = range.s.c; column <= range.e.c; column++) {
    const combined = rowInfo.map(item => mergedOrCellText(item.row, column).toUpperCase().replace(/\s/g, '')).join('')
    if (combined.includes('BREAK') || combined.includes('LUNCH')) markerColumns.add(column)
  }

  // Use the actual numbered period headers. Do not guess period numbers from
  // whichever columns happen to contain text: a FREE cell is still a period.
  const periodColumns = new Map<number, number>()
  for (let column = 2; column <= range.e.c; column++) {
    const headerValue = cellText(headerRow, column).trim()
    const match = headerValue.match(/^(?:P(?:ERIOD)?\s*)?(\d{1,2})$/i)
    const period = match ? Number(match[1]) : Number(headerValue)
    if (Number.isInteger(period) && period >= 1 && period <= 10) periodColumns.set(column, period)
  }
  if (!periodColumns.size) return null

  // A double period can only use adjacent timetable columns. This naturally
  // prevents a pair from crossing a BREAK or LUNCH column.
  const orderedPeriodColumns = [...periodColumns.entries()].sort((a, b) => a[1] - b[1])
  const doublePeriodPairs: Array<[number, number]> = []
  for (let index = 0; index < orderedPeriodColumns.length - 1; index++) {
    const [firstColumn, firstPeriod] = orderedPeriodColumns[index]
    const [nextColumn, nextPeriod] = orderedPeriodColumns[index + 1]
    if (nextColumn === firstColumn + 1 && nextPeriod === firstPeriod + 1) {
      doublePeriodPairs.push([firstPeriod, nextPeriod])
    }
  }

  const allStreams = [...new Set(rowInfo.flatMap(item => item.streams))].sort(streamSort)
  const groupIds = new Map<string, string>()
  const groupId = (key: string) => {
    if (!groupIds.has(key)) groupIds.set(key, crypto.randomUUID())
    return groupIds.get(key)!
  }
  const slotMap = new Map<string, TimetableSlot>()
  for (const item of rowInfo) {
    for (const stream of item.streams) {
      for (const [column, period] of periodColumns) {
        const merge = mergeMap.get(item.row + ':' + column)
        const value = (merge?.value || cellText(item.row, column)).trim()
        // FREE is an available cell, not a timetable activity or a subject.
        if (!value || value.length < 2 || value.toUpperCase() === 'FREE') continue
        const activity = isExcelActivityLabel(value)
        const slot: TimetableSlot = {
          allocation_id: null,
          slot_type: activity ? 'activity' : 'lesson',
          activity_name: activity ? value : null,
          activity_group_id: activity
            ? groupId(merge?.key || ('activity:' + item.day + ':' + period + ':' + value.toUpperCase()))
            : null,
          stream,
          day_of_week: item.day,
          period_no: period,
          start_time: PERIODS.find(periodItem => periodItem.number === period)?.start || null,
          end_time: PERIODS.find(periodItem => periodItem.number === period)?.end || null,
          subject_id: null,
          subject_name: value,
          teacher_profile_id: null,
          teacher_name: '',
        }
        slotMap.set(stream + ':' + item.day + ':' + period, slot)
      }
    }
  }

  const afterClassLabels = new Map<number, Set<string>>()
  for (const item of rowInfo) {
    for (let column = 2; column <= range.e.c; column++) {
      if (periodColumns.has(column) || markerColumns.has(column)) continue
      const merge = mergeMap.get(item.row + ':' + column)
      const value = (merge?.value || cellText(item.row, column)).trim()
      if (!value || !isExcelActivityLabel(value) || value.toUpperCase() === 'FREE') continue
      const labels = afterClassLabels.get(item.day) || new Set<string>()
      labels.add(value)
      afterClassLabels.set(item.day, labels)
    }
  }
  for (const [day, labels] of afterClassLabels) {
    const activityName = [...labels].join(' / ')
    const activityGroup = groupId('after-class:' + day + ':' + activityName.toUpperCase())
    for (const stream of allStreams) {
      const slot: TimetableSlot = {
        allocation_id: null,
        slot_type: 'activity',
        activity_name: activityName,
        activity_group_id: activityGroup,
        stream,
        day_of_week: day,
        period_no: 11,
        start_time: null,
        end_time: null,
        subject_id: null,
        subject_name: activityName,
        teacher_profile_id: null,
        teacher_name: '',
      }
      slotMap.set(stream + ':' + day + ':11', slot)
    }
  }

  const sourceYear = (rows.flat().map(value => String(value)).join(' ').match(/20\d{2}/) || [])[0] || ''
  const slots = [...slotMap.values()].sort((a, b) =>
    a.day_of_week - b.day_of_week || streamSort(a.stream, b.stream) || a.period_no - b.period_no,
  )
  return {
    formKey,
    sheetName,
    sourceYear,
    streams: allStreams,
    slots,
    doublePeriodPairs,
    freeCellCount: Math.max(0, rowInfo.reduce((sum, item) => sum + item.streams.length * periodColumns.size, 0) - slots.filter(slot => slot.period_no <= 10).length),
    lessonCount: slots.filter(slot => (slot.slot_type || 'lesson') === 'lesson').length,
    activityCount: slots.filter(slot => slot.slot_type === 'activity').length,
  }
}

function parseExcelTimetableWorkbook(fileName: string, workbook: XLSX.WorkBook): ExcelImportPreview {
  if (!Array.isArray(workbook.SheetNames) || workbook.SheetNames.length === 0) {
    throw new Error('Faili hili halina worksheet inayosomeka.')
  }

  const parsed: ImportedExcelForm[] = []
  const seen = new Set<string>()
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName]
    if (!sheet) continue
    let result: ImportedExcelForm | null
    try {
      result = parseExcelTimetableSheet(sheetName, sheet)
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err)
      throw new Error('Worksheet "' + sheetName + '" ina tatizo: ' + reason)
    }
    if (!result) continue
    if (seen.has(result.formKey)) {
      throw new Error('Faili lina worksheet zaidi ya moja kwa kidato kilekile: ' + sheetName + '. Acha worksheet moja tu kwa kila kidato.')
    }
    if (!result.streams.length || !result.slots.length) {
      throw new Error('Worksheet "' + sheetName + '" imetambuliwa lakini haina mikondo au vipindi vinavyoweza kuingizwa.')
    }
    seen.add(result.formKey)
    parsed.push(result)
  }

  if (!parsed.length) {
    throw new Error('Hakuna worksheet ya FORM 1, FORM 2, FORM 3 au FORM 4 iliyotambuliwa. Hakikisha kuna mstari wa CLASS, namba za vipindi na safu za mikondo.')
  }

  const years = [...new Set(parsed.map(item => item.sourceYear).filter(Boolean))]
  return {
    fileName,
    sourceYear: years.length === 1 ? years[0] : years.join(', '),
    forms: parsed,
  }
}


const EXCEL_SUBJECT_ALIASES: Record<string, string> = {
  MATH: 'MATHEMATICS',
  MATHS: 'MATHEMATICS',
  KISW: 'KISWAHILI',
  BIO: 'BIOLOGY',
  ENG: 'ENGLISH LANGUAGE',
  ENGLISH: 'ENGLISH LANGUAGE',
  CHEM: 'CHEMISTRY',
  PHY: 'PHYSICS',
  HIST: 'HISTORY',
  GEO: 'GEOGRAPHY',
  EDK: 'ELIMU YA DINI YA KIISLAMU',
  BSTU: 'BUSINESS STUDY',
  CIV: 'CIVICS',
  LT: 'LITERATURE IN ENGLISH',
  HISTMA: 'HISTORY YA TANZANIA NA MAADILI',
  HISMATH: 'HISTORY YA TANZANIA NA MAADILI',
}

function normalizeExcelSubjectKey(value: string): string {
  return value.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z0-9]/g, '')
}

function normalizeExcelTeacherNames(value: string): string[] {
  return value
    .split(/[\/&,]/)
    .map(part => part.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim())
    .filter(Boolean)
}

function prepareExcelImportedSlots(
  imported: ImportedExcelForm,
  allocations: TeachingAllocation[],
  otherPublishedSlots: TimetableSlot[],
): {
  slots: TimetableSlot[]
  unmatchedLabels: string[]
  addedDoublePairs: number
  extendedSinglePeriods: number
} {
  const unmatched = new Set<string>()
  const staged: TimetableSlot[] = []

  for (const sourceSlot of imported.slots) {
    if ((sourceSlot.slot_type || 'lesson') !== 'lesson') {
      staged.push(sourceSlot)
      continue
    }

    const sourceLabel = sourceSlot.subject_name.trim()
    const sourceKey = normalizeExcelSubjectKey(sourceLabel)
    const canonicalKey = normalizeExcelSubjectKey(EXCEL_SUBJECT_ALIASES[sourceKey] || sourceLabel)
    const matches = allocations.filter(allocation => {
      const allocationKey = normalizeExcelSubjectKey(allocation.subject_name)
      const allowedStreams = expandAllocationStreams(allocation.streams)
      return allocationKey === canonicalKey && (!allowedStreams.length || allowedStreams.includes(sourceSlot.stream))
    })

    if (matches.length !== 1) {
      unmatched.add(sourceLabel + ' (Stream ' + sourceSlot.stream + (matches.length > 1 ? ', allocation zaidi ya moja' : ', haipo kwenye Teacher Allocation') + ')')
      continue
    }

    const allocation = matches[0]
    staged.push({
      ...sourceSlot,
      allocation_id: allocation.id,
      subject_id: allocation.subject_id,
      subject_name: allocation.subject_name,
      teacher_profile_id: allocation.teacher_profile_id,
      teacher_name: allocation.teacher_name,
    })
  }

  // Never save a lesson under the original Excel subject label. Require every
  // timetable subject to resolve to exactly one current Supabase allocation.
  if (unmatched.size) {
    return { slots: [], unmatchedLabels: [...unmatched].sort(), addedDoublePairs: 0, extendedSinglePeriods: 0 }
  }

  const occupied = new Map<string, TimetableSlot>()
  for (const slot of staged) occupied.set(cellKey(slot.stream, slot.day_of_week, slot.period_no), slot)

  const quotaRemaining = new Map<string, number>()
  for (const allocation of allocations) {
    const requiredByStream = getAllocationPeriodsByStream(allocation, imported.streams)
    for (const stream of imported.streams) {
      const existing = staged.filter(slot =>
        (slot.slot_type || 'lesson') === 'lesson' &&
        slot.allocation_id === allocation.id &&
        slot.stream === stream,
      ).length
      quotaRemaining.set(allocation.id + '::' + stream, Math.max(0, (requiredByStream[stream] || 0) - existing))
    }
  }

  const pairOptions = new Map<number, number[]>()
  for (const [first, second] of imported.doublePeriodPairs) {
    pairOptions.set(first, [...(pairOptions.get(first) || []), second])
    pairOptions.set(second, [...(pairOptions.get(second) || []), first])
  }
  for (const values of pairOptions.values()) values.sort((a, b) => a - b)

  const teacherBusy = new Set<string>()
  const addBusySlots = (source: TimetableSlot[]) => {
    for (const slot of source) {
      if ((slot.slot_type || 'lesson') !== 'lesson') continue
      for (const teacher of normalizeExcelTeacherNames(slot.teacher_name)) {
        teacherBusy.add(teacher + '::' + slot.day_of_week + '::' + slot.period_no)
      }
    }
  }
  addBusySlots([...staged, ...otherPublishedSlots])

  const teacherCanTeach = (allocation: TeachingAllocation, day: number, periods: number[]) => {
    const teachers = normalizeExcelTeacherNames(allocation.teacher_name)
    return periods.every(period => teachers.every(teacher => !teacherBusy.has(teacher + '::' + day + '::' + period)))
  }

  const makeAllocationSlot = (allocation: TeachingAllocation, stream: string, day: number, periodNumber: number): TimetableSlot | null => {
    const period = PERIODS.find(item => item.number === periodNumber)
    if (!period) return null
    return {
      allocation_id: allocation.id,
      slot_type: 'lesson',
      activity_name: null,
      activity_group_id: null,
      stream,
      day_of_week: day,
      period_no: periodNumber,
      start_time: period.start,
      end_time: period.end,
      subject_id: allocation.subject_id,
      subject_name: allocation.subject_name,
      teacher_profile_id: allocation.teacher_profile_id,
      teacher_name: allocation.teacher_name,
    }
  }

  const findUnpairedLessons = () => {
    const paired = new Set<string>()
    const lessonSlots = staged
      .filter(slot => (slot.slot_type || 'lesson') === 'lesson')
      .slice()
      .sort((a, b) => a.day_of_week - b.day_of_week || STREAM_LABELS.indexOf(a.stream) - STREAM_LABELS.indexOf(b.stream) || a.period_no - b.period_no)

    for (const slot of lessonSlots) {
      const key = cellKey(slot.stream, slot.day_of_week, slot.period_no)
      if (paired.has(key)) continue
      const neighbor = (pairOptions.get(slot.period_no) || [])
        .map(period => occupied.get(cellKey(slot.stream, slot.day_of_week, period)))
        .find(candidate => candidate &&
          (candidate.slot_type || 'lesson') === 'lesson' &&
          candidate.allocation_id === slot.allocation_id &&
          !paired.has(cellKey(candidate.stream, candidate.day_of_week, candidate.period_no)))
      if (neighbor) {
        paired.add(key)
        paired.add(cellKey(neighbor.stream, neighbor.day_of_week, neighbor.period_no))
      }
    }
    return lessonSlots.filter(slot => !paired.has(cellKey(slot.stream, slot.day_of_week, slot.period_no)))
  }

  let extendedSinglePeriods = 0
  // First extend an existing single lesson into a free adjacent period. This
  // checks both the period before and after it, but never crosses a break.
  for (const single of findUnpairedLessons()) {
    const remainingKey = single.allocation_id + '::' + single.stream
    const remaining = quotaRemaining.get(remainingKey) || 0
    if (remaining < 1) continue
    const freeNeighbors = (pairOptions.get(single.period_no) || [])
      .filter(period => !occupied.has(cellKey(single.stream, single.day_of_week, period)))
      .sort((a, b) => {
        const nextFirst = (a > single.period_no ? 0 : 1) - (b > single.period_no ? 0 : 1)
        return nextFirst || a - b
      })
    const chosen = freeNeighbors.find(period => {
      const slot = staged.find(item => item.allocation_id === single.allocation_id && item.stream === single.stream &&
        item.day_of_week === single.day_of_week && Math.abs(item.period_no - period) === 1)
      return !slot && teacherCanTeach(allocations.find(item => item.id === single.allocation_id)!, single.day_of_week, [period])
    })
    if (chosen == null) continue
    const allocation = allocations.find(item => item.id === single.allocation_id)
    if (!allocation) continue
    const added = makeAllocationSlot(allocation, single.stream, single.day_of_week, chosen)
    if (!added) continue
    staged.push(added)
    occupied.set(cellKey(added.stream, added.day_of_week, added.period_no), added)
    for (const teacher of normalizeExcelTeacherNames(added.teacher_name)) {
      teacherBusy.add(teacher + '::' + added.day_of_week + '::' + added.period_no)
    }
    quotaRemaining.set(remainingKey, remaining - 1)
    extendedSinglePeriods += 1
  }

  const dayLoad = (stream: string, day: number) => staged.filter(slot =>
    slot.stream === stream && slot.day_of_week === day && (slot.slot_type || 'lesson') === 'lesson',
  ).length
  const bandFor = (period: number) => period <= 4 ? 0 : period <= 8 ? 1 : 2
  const bandLoad = (stream: string, day: number, band: number) => staged.filter(slot =>
    slot.stream === stream && slot.day_of_week === day &&
    (slot.slot_type || 'lesson') === 'lesson' && bandFor(slot.period_no) === band,
  ).length

  let addedDoublePairs = 0
  // Fill only two adjacent free cells at a time. Existing lessons and special
  // activities are never overwritten; a teacher is not booked in two streams.
  while (true) {
    const candidates: Array<{ allocation: TeachingAllocation; stream: string; day: number; first: number; second: number; score: number }> = []
    for (const allocation of allocations) {
      const teachers = normalizeExcelTeacherNames(allocation.teacher_name)
      for (const stream of imported.streams) {
        if ((quotaRemaining.get(allocation.id + '::' + stream) || 0) < 2) continue
        const allowed = expandAllocationStreams(allocation.streams)
        if (allowed.length && !allowed.includes(stream)) continue
        for (let day = 1; day <= 5; day++) {
          for (const [first, second] of imported.doublePeriodPairs) {
            if (occupied.has(cellKey(stream, day, first)) || occupied.has(cellKey(stream, day, second))) continue
            if (!teacherCanTeach(allocation, day, [first, second])) continue
            const score =
              dayLoad(stream, day) * 100 +
              bandLoad(stream, day, bandFor(first)) * 30 +
              teachers.length * 0.01 +
              day * 0.001 +
              first * 0.0001
            candidates.push({ allocation, stream, day, first, second, score })
          }
        }
      }
    }
    candidates.sort((a, b) => a.score - b.score)
    const best = candidates[0]
    if (!best) break
    const firstSlot = makeAllocationSlot(best.allocation, best.stream, best.day, best.first)
    const secondSlot = makeAllocationSlot(best.allocation, best.stream, best.day, best.second)
    if (!firstSlot || !secondSlot) break
    staged.push(firstSlot, secondSlot)
    occupied.set(cellKey(best.stream, best.day, best.first), firstSlot)
    occupied.set(cellKey(best.stream, best.day, best.second), secondSlot)
    for (const period of [best.first, best.second]) {
      for (const teacher of normalizeExcelTeacherNames(best.allocation.teacher_name)) {
        teacherBusy.add(teacher + '::' + best.day + '::' + period)
      }
    }
    const remainingKey = best.allocation.id + '::' + best.stream
    quotaRemaining.set(remainingKey, (quotaRemaining.get(remainingKey) || 0) - 2)
    addedDoublePairs += 1
  }

  const slots = staged.sort((a, b) =>
    a.day_of_week - b.day_of_week || STREAM_LABELS.indexOf(a.stream) - STREAM_LABELS.indexOf(b.stream) || a.period_no - b.period_no,
  )
  return { slots, unmatchedLabels: [], addedDoublePairs, extendedSinglePeriods }
}

export default function TimetableManagement() {
  const [forms, setForms] = useState<FormRow[]>([])
  const [history, setHistory] = useState<TimetableRow[]>([])
  const [formId, setFormId] = useState('')
  const [academicYear, setAcademicYear] = useState(DEFAULT_YEAR)
  const [selectedStreams, setSelectedStreams] = useState<string[]>([])
  const [allocations, setAllocations] = useState<TeachingAllocation[]>([])
  const [slots, setSlots] = useState<TimetableSlot[]>([])
  const [otherPublishedSlots, setOtherPublishedSlots] = useState<TimetableSlot[]>([])
  const [editorReady, setEditorReady] = useState(false)
  const [savedId, setSavedId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const draftIdRef = useRef<string | null>(null)
  const saveInFlightRef = useRef(false)
  const draftContextRef = useRef(0)
  const lastSavedDraftRef = useRef<{ formId: string; academicYear: string; streams: string[]; slots: TimetableSlot[] } | null>(null)
  const [publishing, setPublishing] = useState(false)
  const [loading, setLoading] = useState(true)
  const [starting, setStarting] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [activeCell, setActiveCell] = useState<ActiveCell | null>(null)
  const [modalTab, setModalTab] = useState<'lesson' | 'activity'>('lesson')
  const [subjectSearch, setSubjectSearch] = useState('')
  const [customActivity, setCustomActivity] = useState('')
  const [specialPeriodCount, setSpecialPeriodCount] = useState(1)
  const [specialStreams, setSpecialStreams] = useState<string[]>([])
  const [generatorOpen, setGeneratorOpen] = useState(false)
  const [generatorAllocationId, setGeneratorAllocationId] = useState('')
  const [generatorStreams, setGeneratorStreams] = useState<string[]>([])
  const [generatingSubject, setGeneratingSubject] = useState(false)
  const [excelImportPreview, setExcelImportPreview] = useState<ExcelImportPreview | null>(null)
  const [readingExcel, setReadingExcel] = useState(false)
  const [importingExcel, setImportingExcel] = useState(false)

  const selectedForm = forms.find(form => form.id === formId)
  const selectedStreamsSorted = useMemo(() => [...selectedStreams].sort(streamSort), [selectedStreams])
  const generatorAllocation = allocations.find(item => item.id === generatorAllocationId)
  const generatorAllowedStreams = generatorAllocation
    ? expandAllocationStreams(generatorAllocation.streams)
    : []
  const generatorPeriodsByStream = generatorAllocation
    ? getAllocationPeriodsByStream(generatorAllocation, generatorStreams)
    : {}
  const latestDraftRef = useRef({ formId, academicYear, streams: selectedStreamsSorted, slots })
  latestDraftRef.current = { formId, academicYear, streams: selectedStreamsSorted, slots }
  const editorReadyRef = useRef(editorReady)
  editorReadyRef.current = editorReady
  const slotsByCell = useMemo(() => {
    const map = new Map<string, TimetableSlot>()
    for (const slot of slots) map.set(cellKey(slot.stream, slot.day_of_week, slot.period_no), slot)
    return map
  }, [slots])

  const validation = useMemo(
    () => validateManualTimetable(allocations, selectedStreamsSorted, slots, otherPublishedSlots),
    [allocations, selectedStreamsSorted, slots, otherPublishedSlots],
  )

  const usedAllocations = useMemo(() => {
    const ids = new Set(slots.filter(slot => (slot.slot_type || 'lesson') === 'lesson').map(slot => slot.allocation_id).filter(Boolean))
    return allocations.filter(item => ids.has(item.id))
  }, [allocations, slots])

  const unlinkedTeachers = useMemo(
    () => [...new Set(usedAllocations.filter(item => !item.teacher_profile_id).map(item => item.teacher_name))],
    [usedAllocations],
  )

  const lessonCount = slots.filter(slot => (slot.slot_type || 'lesson') === 'lesson').length
  const activityCount = slots.filter(slot => slot.slot_type === 'activity').length
  const blankCount = Math.max(0, selectedStreamsSorted.length * SCHOOL_DAYS.length * (PERIODS.length + 1) - slots.length)

  async function loadHistory() {
    const { data, error: loadError } = await supabase
      .from('timetables')
      .select('id,form_id,academic_year,stream_count,streams,status,created_at,published_at')
      .order('created_at', { ascending: false })
      .limit(40)
    if (loadError) throw loadError
    setHistory((data || []) as TimetableRow[])
  }

  async function loadAllocations(targetFormId: string, targetYear: string) {
    const { data, error: allocationError } = await supabase
      .from('teaching_allocations_2027')
      .select('id,form_id,teacher_profile_id,teacher_name,subject_id,subject_name,periods_per_week,streams,academic_year')
      .eq('form_id', targetFormId)
      .eq('academic_year', targetYear)
      .order('subject_name')
    if (allocationError) throw allocationError
    return (data || []) as TeachingAllocation[]
  }

  async function loadOtherPublishedSlots(targetFormId: string, targetYear: string) {
    const { data: published, error: parentError } = await supabase
      .from('timetables')
      .select('id,form_id')
      .eq('academic_year', targetYear)
      .eq('status', 'published')
      .neq('form_id', targetFormId)
    if (parentError) throw parentError
    const ids = (published || []).map(item => item.id as string)
    if (!ids.length) return [] as TimetableSlot[]
    const { data, error: slotsError } = await supabase
      .from('timetable_slots')
      .select('timetable_id,allocation_id,slot_type,activity_name,activity_group_id,stream,day_of_week,period_no,start_time,end_time,subject_id,subject_name,teacher_profile_id,teacher_name')
      .in('timetable_id', ids)
    if (slotsError) throw slotsError
    return ((data || []) as TimetableSlot[]).map(slotFromRow)
  }

  useEffect(() => {
    let active = true
    async function init() {
      setLoading(true)
      setError('')
      try {
        const { data, error: formsError } = await supabase.from('forms').select('id,name').order('name')
        if (formsError) throw formsError
        if (!active) return
        setForms((data || []) as FormRow[])
        await loadHistory()
      } catch (err) {
        if (active) setError(formatError(err, 'Imeshindikana kupakia taarifa za ratiba.'))
      } finally {
        if (active) setLoading(false)
      }
    }
    void init()
    return () => { active = false }
  }, [])

  function resetEditor() {
    draftContextRef.current += 1
    lastSavedDraftRef.current = null
    setEditorReady(false)
    setAllocations([])
    setSlots([])
    setOtherPublishedSlots([])
    setSavedId(null)
    draftIdRef.current = null
    setActiveCell(null)
    setNotice('')
    setError('')
  }

  function chooseForm(nextFormId: string) {
    setFormId(nextFormId)
    const form = forms.find(item => item.id === nextFormId)
    setSelectedStreams(form ? suggestedStreamsForForm(form.name) : [])
    resetEditor()
  }

  function toggleStream(stream: string) {
    const exists = selectedStreams.includes(stream)
    if (!exists && selectedStreams.length >= 10) { setError('Idadi ya juu ni mikondo 10.'); return }
    if (exists && selectedStreams.length <= 2) { setError('Lazima ubaki na angalau mikondo 2.'); return }
    if (exists && editorReady && slots.some(slot => slot.stream === stream) &&
        !window.confirm('Stream ' + stream + ' ina vipindi vilivyopangwa. Ukiiondoa, vipindi vyake vyote vitaondolewa kwenye Draft. Endelea?')) return
    const next = (exists ? selectedStreams.filter(item => item !== stream) : [...selectedStreams, stream]).sort(streamSort)
    setSelectedStreams(next)
    setSlots(previous => {
      const retained = previous.filter(slot => next.includes(slot.stream))
      return editorReady
        ? seedSpecialPeriodsFromPreviousYear(selectedForm?.name || '', next, retained).slots
        : retained
    })
    setError('')
  }

  function toggleSpecialStream(stream: string) {
    setSpecialStreams(current => current.includes(stream)
      ? current.filter(item => item !== stream)
      : [...current, stream].sort(streamSort))
  }

  function openSubjectGenerator() {
    setGeneratorAllocationId('')
    setGeneratorStreams([...selectedStreamsSorted])
    setGeneratorOpen(true)
    setError('')
  }

  function chooseGeneratorAllocation(nextId: string) {
    const allocation = allocations.find(item => item.id === nextId)
    const allowed = allocation ? expandAllocationStreams(allocation.streams) : []
    const defaults = selectedStreamsSorted.filter(stream => !allowed.length || allowed.includes(stream))
    setGeneratorAllocationId(nextId)
    setGeneratorStreams(defaults)
  }

  function toggleGeneratorStream(stream: string) {
    const allocation = generatorAllocation
    const allowed = allocation ? expandAllocationStreams(allocation.streams) : []
    if (allowed.length && !allowed.includes(stream)) return
    setGeneratorStreams(current => current.includes(stream)
      ? current.filter(item => item !== stream)
      : [...current, stream].sort(streamSort))
  }

  function generateSelectedSubject() {
    if (!generatorAllocation) {
      setError('Chagua somo kutoka Teacher Allocation kwanza.')
      return
    }
    if (!generatorStreams.length) {
      setError('Chagua angalau mkondo mmoja.')
      return
    }
    if (!Number.isFinite(Number(generatorAllocation.periods_per_week)) || Number(generatorAllocation.periods_per_week) <= 0) {
      setError(generatorAllocation.subject_name + ' haina idadi sahihi ya vipindi kwa wiki kwenye Teacher Allocation.')
      return
    }
    if (Number(generatorAllocation.periods_per_week) % 2 !== 0) {
      setError(generatorAllocation.subject_name + ': idadi ya vipindi kwenye Teacher Allocation lazima iwe shufwa kwa sababu mfumo hupanga vipindi viwili vinavyofuatana tu.')
      return
    }

    setGeneratingSubject(true)
    setError('')
    try {
      const generated = generateSubjectFromAllocation(
        generatorAllocation,
        generatorStreams,
        slots,
        otherPublishedSlots,
      )
      if (generated.error) {
        setError(generated.error + ' Ratiba haikubadilishwa.')
        return
      }
      setSlots(generated.slots)
      setGeneratorOpen(false)
      const summary = Object.entries(generated.perStream)
        .map(([stream, data]) => 'Stream ' + stream + ': ' + (data.alreadyScheduled + data.added) + '/' + data.required)
        .join(' · ')
      setNotice(
        generated.added
          ? generatorAllocation.subject_name + ' imepangwa. Vipindi vipya: ' + generated.added + '. ' + summary + '. Mabadiliko yanahifadhiwa Supabase kiotomatiki.'
          : generatorAllocation.subject_name + ' tayari imetimiza idadi ya vipindi kwenye mikondo uliyochagua. ' + summary + '.',
      )
    } catch (err) {
      setError(formatError(err, 'Imeshindikana kuzalisha somo.'))
    } finally {
      setGeneratingSubject(false)
    }
  }

  async function startNewTimetable() {
    draftContextRef.current += 1
    lastSavedDraftRef.current = null
    if (!formId) {
      setError('Chagua kidato kwanza.')
      return
    }
    if (selectedStreams.length < 2 || selectedStreams.length > 10) {
      setError('Chagua kati ya mikondo 2 hadi 10.')
      return
    }
    if (!/^20\d{2}$/.test(academicYear)) {
      setError('Weka mwaka sahihi wa tarakimu nne.')
      return
    }

    setStarting(true)
    setError('')
    setNotice('')
    try {
      const [source, existing] = await Promise.all([
        loadAllocations(formId, academicYear),
        loadOtherPublishedSlots(formId, academicYear),
      ])
      setAllocations(source)
      setOtherPublishedSlots(existing)
      const formName = forms.find(item => item.id === formId)?.name || ''
      const seededSpecials = seedSpecialPeriodsFromPreviousYear(formName, selectedStreamsSorted, [])
      setSlots(seededSpecials.slots)
      setSavedId(null)
      draftIdRef.current = null
      setEditorReady(true)
      const allocationMessage = source.length
        ? 'Teacher Allocation ' + source.length + ' zimepakiwa.'
        : 'Hakuna Teacher Allocation ya mwaka huu; ongeza allocation ili kuzalisha masomo.'
      const specialMessage = seededSpecials.added
        ? ' Vipindi maalumu ' + seededSpecials.added + ' vimewekwa kutoka Excel ya 2026.'
        : ' Hakuna kipindi maalumu cha Excel kilichopatikana kwa kidato hiki.'
      setNotice(allocationMessage + specialMessage + (seededSpecials.conflicts.length
        ? ' Migongano ya template: ' + seededSpecials.conflicts.join(' ')
        : ' Sasa unaweza kuzalisha somo moja moja kwa Teacher Allocation.'))
    } catch (err) {
      setError(formatError(err, 'Imeshindikana kufungua timetable tupu.'))
    } finally {
      setStarting(false)
    }
  }


  async function handleExcelUpload(file: File) {
    setReadingExcel(true)
    setError('')
    setNotice('')
    setExcelImportPreview(null)
    try {
      const extension = file.name.split('.').pop()?.toLowerCase()
      if (extension !== 'xlsx' && extension !== 'xls') {
        throw new Error('Chagua faili la Excel lenye mwisho wa .xlsx au .xls.')
      }
      if (!file.size) {
        throw new Error('Faili ulilochagua halina data (ni tupu).')
      }
      if (file.size > 20 * 1024 * 1024) {
        throw new Error('Faili limezidi ukubwa wa MB 20. Hifadhi nakala ndogo ya Excel kisha ujaribu tena.')
      }
      if (typeof file.arrayBuffer !== 'function') {
        throw new Error('Kivinjari hiki hakiwezi kusoma faili. Tumia toleo jipya la Chrome au Edge.')
      }

      const bytes = await file.arrayBuffer()
      if (!bytes.byteLength) throw new Error('Excel haikutoa data inayoweza kusomwa.')
      const workbook = XLSX.read(bytes, { type: 'array', cellDates: false })
      const preview = parseExcelTimetableWorkbook(file.name, workbook)
      setExcelImportPreview(preview)
      const formNames = preview.forms.map(item => item.sheetName).join(', ')
      setNotice('Excel imesomwa. Vidato vilivyopatikana: ' + formNames + '. Mwaka wa awali: ' + (preview.sourceYear || 'haujatambuliwa') + '.')
    } catch (err) {
      setExcelImportPreview(null)
      setError(formatError(err, 'Imeshindikana kusoma Excel. Hakikisha faili halijaharibika na ni .xlsx au .xls.'))
    } finally {
      setReadingExcel(false)
    }
  }

  async function importExcelDrafts() {
    if (!excelImportPreview || !excelImportPreview.forms.length) return
    if (!/^20\d{2}$/.test(academicYear)) {
      setError('Weka mwaka wa sasa wa tarakimu nne kabla ya kuingiza Excel.')
      return
    }
    setImportingExcel(true)
    setError('')
    setNotice('')
    const completed: string[] = []
    const failed: ImportedExcelForm[] = []
    const issues: string[] = []
    let totalAddedDoublePairs = 0
    let totalExtendedPeriods = 0
    try {
      for (const imported of excelImportPreview.forms) {
        const matchedForm = forms.find(item => normalizeFormLookup(item.name) === imported.formKey)
        if (!matchedForm) {
          issues.push(imported.sheetName + ': kidato hiki hakipo kwenye mfumo.')
          failed.push(imported)
          continue
        }
        if (imported.streams.length < 2 || imported.streams.length > 10) {
          issues.push(imported.sheetName + ': mikondo iliyosomwa ni ' + imported.streams.join(', ') + '. Mfumo unahitaji mikondo 2–10.')
          failed.push(imported)
          continue
        }

        const targetAllocations = await loadAllocations(matchedForm.id, academicYear)
        if (!targetAllocations.length) {
          issues.push(imported.sheetName + ': hakuna Teacher Allocation ya mwaka ' + academicYear + '. Weka Teacher Allocation kwanza.')
          failed.push(imported)
          continue
        }
        const otherPublishedSlots = await loadOtherPublishedSlots(matchedForm.id, academicYear)
        const prepared = prepareExcelImportedSlots(imported, targetAllocations, otherPublishedSlots)
        if (prepared.unmatchedLabels.length) {
          issues.push(imported.sheetName + ': masomo haya hayakuweza kuunganishwa na Teacher Allocation ya Supabase: ' +
            prepared.unmatchedLabels.join(', ') + '. Rekebisha majina/Teacher Allocation kisha pakia tena Excel.')
          failed.push(imported)
          continue
        }

        const payload = prepared.slots.map(slot => ({
          allocation_id: slot.allocation_id,
          slot_type: slot.slot_type || 'lesson',
          activity_name: slot.activity_name || null,
          activity_group_id: slot.activity_group_id || null,
          stream: slot.stream,
          day_of_week: slot.day_of_week,
          period_no: slot.period_no,
          start_time: slot.start_time,
          end_time: slot.end_time,
          subject_id: slot.subject_id,
          subject_name: slot.subject_name,
          teacher_profile_id: slot.teacher_profile_id,
          teacher_name: slot.teacher_name || '',
        }))
        const { data, error: saveError } = await supabase.functions.invoke('mwiseco-admin-api', {
          body: {
            action: 'save_timetable_draft',
            timetable_id: null,
            form_id: matchedForm.id,
            academic_year: academicYear,
            streams: imported.streams,
            slots: payload,
          },
        })
        if (saveError) throw saveError
        if (!data?.ok || !data?.id) throw new Error(data?.error || 'Imeshindikana kuhifadhi ' + imported.sheetName + '.')
        completed.push(matchedForm.name)
        totalAddedDoublePairs += prepared.addedDoublePairs
        totalExtendedPeriods += prepared.extendedSinglePeriods
      }
      await loadHistory()
      if (failed.length) {
        setExcelImportPreview({ ...excelImportPreview, forms: failed })
        setNotice('Draft zimeundwa kwa: ' + (completed.join(', ') || 'hakuna') + '.')
        setError(issues.join(' '))
      } else {
        setExcelImportPreview(null)
        setNotice(
          'Excel imeingizwa kikamilifu. Draft zimeundwa kwa ' + completed.join(', ') + ' kwa mwaka ' + academicYear +
          '. Mfumo umeongeza ' + totalAddedDoublePairs + ' jozi mpya za double na kuunganisha ' + totalExtendedPeriods +
          ' vipindi vya pekee na jirani yake. Majina ya masomo na walimu yametoka Teacher Allocation ya Supabase. ' +
          'Fungua Draft kwenye Historia ili kuhariri kabla ya Publish.',
        )
      }
    } catch (err) {
      setError(formatError(err, 'Imeshindikana kuingiza Excel kwenye Supabase.'))
    } finally {
      setImportingExcel(false)
    }
  }

  async function editDraft(row: TimetableRow) {
    draftContextRef.current += 1
    lastSavedDraftRef.current = null
    setLoading(true)
    setError('')
    setNotice('')
    try {
      const [source, other, slotResult] = await Promise.all([
        loadAllocations(row.form_id, row.academic_year),
        loadOtherPublishedSlots(row.form_id, row.academic_year),
        supabase
          .from('timetable_slots')
          .select('id,timetable_id,allocation_id,slot_type,activity_name,activity_group_id,stream,day_of_week,period_no,start_time,end_time,subject_id,subject_name,teacher_profile_id,teacher_name')
          .eq('timetable_id', row.id)
          .order('day_of_week')
          .order('period_no'),
      ])
      if (slotResult.error) throw slotResult.error
      setFormId(row.form_id)
      setAcademicYear(row.academic_year)
      setSelectedStreams((row.streams || []).slice().sort(streamSort))
      setAllocations(source)
      setOtherPublishedSlots(other)
      const formName = forms.find(item => item.id === row.form_id)?.name || ''
      const seededSpecials = seedSpecialPeriodsFromPreviousYear(
        formName,
        (row.streams || []).slice().sort(streamSort),
        ((slotResult.data || []) as TimetableSlot[]).map(slotFromRow),
      )
      setSlots(seededSpecials.slots)
      setSavedId(row.id)
      draftIdRef.current = row.id
      setEditorReady(true)
      setActiveCell(null)
      setNotice(
        'Draft imefunguliwa.' +
        (seededSpecials.added ? ' Vipindi maalumu ' + seededSpecials.added + ' vilivyokosekana vimeongezwa kutoka Excel ya 2026.' : '') +
        (seededSpecials.conflicts.length ? ' Hakiki: ' + seededSpecials.conflicts.join(' ') : ' Unaweza kuhariri au kuzalisha masomo.'),
      )
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (err) {
      setError(formatError(err, 'Imeshindikana kufungua rasimu.'))
    } finally {
      setLoading(false)
    }
  }

  function openCell(stream: string, day: number, period: number) {
    setActiveCell({ stream, day, period })
    const existing = slotsByCell.get(cellKey(stream, day, period))
    const existingGroup = existing?.activity_group_id ? slots.filter(slot => slot.activity_group_id === existing.activity_group_id) : []
    setModalTab(period === AFTER_CLASS_PERIOD || existing?.slot_type === 'activity' ? 'activity' : 'lesson')
    setSubjectSearch('')
    setCustomActivity(existing?.slot_type === 'activity' ? (existing.activity_name || existing.subject_name || '') : '')
    setSpecialPeriodCount(Math.max(1, new Set(existingGroup.map(slot => slot.period_no)).size))
    setSpecialStreams(existingGroup.length ? [...new Set(existingGroup.map(slot => slot.stream))].sort(streamSort) : [stream])
    setError('')
  }

  function replaceCell(nextSlot: TimetableSlot | null) {
    if (!activeCell) return
    const key = cellKey(activeCell.stream, activeCell.day, activeCell.period)
    const existing = slotsByCell.get(key)
    setSlots(current => {
      const remaining = current.filter(slot => existing?.activity_group_id
        ? slot.activity_group_id !== existing.activity_group_id
        : cellKey(slot.stream, slot.day_of_week, slot.period_no) !== key)
      return nextSlot ? [...remaining, nextSlot].sort((a, b) =>
        a.day_of_week - b.day_of_week || streamSort(a.stream, b.stream) || a.period_no - b.period_no,
      ) : remaining
    })
    setActiveCell(null)
    setNotice('Mabadiliko yamewekwa. Yanahifadhiwa Supabase kiotomatiki...')
    setError('')
  }

  function chooseLesson(allocation: TeachingAllocation) {
    if (!activeCell) return
    const period = PERIODS.find(item => item.number === activeCell.period)
    if (!period) return
    const allowed = expandAllocationStreams(allocation.streams)
    if (allowed.length && !allowed.includes(activeCell.stream)) {
      setError(allocation.subject_name + ' haijaidhinishwa kwa Stream ' + activeCell.stream + ' kwenye Teacher Allocation.')
      return
    }
    replaceCell({
      allocation_id: allocation.id, slot_type: 'lesson', activity_name: null, activity_group_id: null,
      stream: activeCell.stream, day_of_week: activeCell.day, period_no: activeCell.period,
      start_time: period.start, end_time: period.end, subject_id: allocation.subject_id,
      subject_name: allocation.subject_name, teacher_profile_id: allocation.teacher_profile_id,
      teacher_name: allocation.teacher_name,
    })
    const nextNumbers = getConsecutivePeriodNumbers(activeCell.period, 2)
    const nextPeriod = nextNumbers.length === 2 ? PERIODS.find(item => item.number === nextNumbers[1]) : undefined
    const nextKey = nextPeriod ? cellKey(activeCell.stream, activeCell.day, nextPeriod.number) : ''
    if (nextPeriod && Number(allocation.periods_per_week || 0) >= 2 && !slotsByCell.has(nextKey)) {
      setSlots(current => current.some(slot => cellKey(slot.stream, slot.day_of_week, slot.period_no) === nextKey)
        ? current
        : [...current, { allocation_id: allocation.id, slot_type: 'lesson', activity_name: null, activity_group_id: null,
            stream: activeCell.stream, day_of_week: activeCell.day, period_no: nextPeriod.number,
            start_time: nextPeriod.start, end_time: nextPeriod.end, subject_id: allocation.subject_id,
            subject_name: allocation.subject_name, teacher_profile_id: allocation.teacher_profile_id, teacher_name: allocation.teacher_name }])
      setNotice(allocation.subject_name + ' imewekwa kwenye vipindi viwili vinavyofuatana bila kuvuka Break au Lunch. Inahifadhiwa kiotomatiki.')
    }
  }

  function chooseActivity(activityName: string) {
    if (!activeCell || !activityName.trim()) return
    const periods = activeCell.period === AFTER_CLASS_PERIOD
      ? [AFTER_CLASS_PERIOD]
      : getConsecutivePeriodNumbers(activeCell.period, specialPeriodCount)
    if (periods.length !== specialPeriodCount) {
      setError('Vipindi maalumu lazima vifuatane bila kuvuka Break, Lunch au mwisho wa ratiba.')
      return
    }
    const targets = [...new Set(specialStreams)].sort(streamSort)
    if (!targets.length) { setError('Chagua angalau mkondo mmoja kwa kipindi maalumu.'); return }
    const groupId = crypto.randomUUID()
    const keys = new Set(targets.flatMap(stream => periods.map(periodNo => cellKey(stream, activeCell.day, periodNo))))
    const currentGroupId = slotsByCell.get(cellKey(activeCell.stream, activeCell.day, activeCell.period))?.activity_group_id
    if (slots.some(slot => keys.has(cellKey(slot.stream, slot.day_of_week, slot.period_no)) && slot.activity_group_id !== currentGroupId)) {
      setError('Baadhi ya visanduku vilivyochaguliwa vina ratiba tayari. Vifute kwanza au chagua vipindi vingine.'); return
    }
    const nextSlots: TimetableSlot[] = targets.flatMap(stream => periods.map(periodNo => {
      const period = PERIODS.find(item => item.number === periodNo)
      return { allocation_id: null, slot_type: 'activity' as const, activity_name: activityName.trim(), activity_group_id: groupId,
        stream, day_of_week: activeCell.day, period_no: periodNo, start_time: period?.start ?? AFTER_CLASS_TIME.start,
        end_time: period?.end ?? AFTER_CLASS_TIME.end, subject_id: null, subject_name: activityName.trim(),
        teacher_profile_id: null, teacher_name: '' }
    }))
    setSlots(current => [...current.filter(slot => !currentGroupId || slot.activity_group_id !== currentGroupId), ...nextSlots].sort((a,b) => a.day_of_week-b.day_of_week || streamSort(a.stream,b.stream) || a.period_no-b.period_no))
    setActiveCell(null)
    setNotice('Kipindi maalumu kimewekwa kwenye mikondo na vipindi ulivyochagua. Kinahifadhiwa kiotomatiki.')
  }

  async function saveDraft(): Promise<boolean> {
    if (!editorReadyRef.current || saveInFlightRef.current) return false
    const snapshot = latestDraftRef.current
    const contextVersion = draftContextRef.current
    if (!snapshot.formId || snapshot.streams.length < 2 || snapshot.streams.length > 10) return false
    saveInFlightRef.current = true
    setSaving(true)
    try {
      const payload = snapshot.slots.map(slot => ({
        allocation_id: slot.allocation_id, slot_type: slot.slot_type || 'lesson',
        activity_name: slot.activity_name || null, activity_group_id: slot.activity_group_id || null,
        stream: slot.stream, day_of_week: slot.day_of_week, period_no: slot.period_no,
        start_time: slot.start_time, end_time: slot.end_time, subject_id: slot.subject_id,
        subject_name: slot.subject_name, teacher_profile_id: slot.teacher_profile_id, teacher_name: slot.teacher_name || '',
      }))
      const { data, error: saveError } = await supabase.functions.invoke('mwiseco-admin-api', {
        body: {
          action: 'save_timetable_draft',
          timetable_id: contextVersion === draftContextRef.current ? draftIdRef.current : null,
          form_id: snapshot.formId,
          academic_year: snapshot.academicYear,
          streams: snapshot.streams,
          slots: payload,
        },
      })
      if (saveError) throw saveError
      if (!data?.ok || !data?.id) throw new Error(data?.error || 'Imeshindikana kuhifadhi ratiba.')
      if (contextVersion === draftContextRef.current) {
        const id = data.id as string
        draftIdRef.current = id
        lastSavedDraftRef.current = snapshot
        setSavedId(id)
        await loadHistory()
        setNotice('Imehifadhiwa Supabase kiotomatiki.')
      }
      return true
    } catch (err) {
      if (contextVersion === draftContextRef.current) {
        setError(formatError(err, 'Imeshindikana kuhifadhi mabadiliko kiotomatiki.'))
      }
      return false
    } finally {
      saveInFlightRef.current = false
      setSaving(false)
      const latest = latestDraftRef.current
      if (contextVersion !== draftContextRef.current) {
        if (editorReadyRef.current) window.setTimeout(() => { void saveDraft() }, 250)
      } else if (latest.slots !== snapshot.slots || latest.streams !== snapshot.streams ||
                 latest.formId !== snapshot.formId || latest.academicYear !== snapshot.academicYear) {
        window.setTimeout(() => { void saveDraft() }, 250)
      }
    }
  }

  async function flushDraftSave(): Promise<boolean> {
    for (let attempt = 0; attempt < 20; attempt++) {
      while (saveInFlightRef.current) {
        await new Promise(resolve => window.setTimeout(resolve, 50))
      }
      const snapshot = latestDraftRef.current
      const lastSaved = lastSavedDraftRef.current
      if (lastSaved && lastSaved.formId === snapshot.formId &&
          lastSaved.academicYear === snapshot.academicYear &&
          lastSaved.streams === snapshot.streams && lastSaved.slots === snapshot.slots) {
        return true
      }
      const saved = await saveDraft()
      if (!saved) return false
    }
    return false
  }
  useEffect(() => {
    if (!editorReady || !formId || selectedStreamsSorted.length < 2) return
    const timer = window.setTimeout(() => { void saveDraft() }, 900)
    return () => window.clearTimeout(timer)
  }, [editorReady, formId, academicYear, selectedStreamsSorted.join(','), slots])
  async function publish() {
    if (!savedId && !draftIdRef.current) {
      setError('Hifadhi Draft kwanza kabla ya Publish.')
      return
    }
    if (!slots.length) {
      setError('Ratiba haina vipindi au shughuli zilizopangwa.')
      return
    }
    if (validation.errors.length) {
      setError('Kuna makosa yanayozuia Publish. Rekebisha migongano na taarifa zisizo sahihi zilizoonyeshwa.')
      return
    }

    setPublishing(true)
    setError('')
    setNotice('')
    try {
      const draftSaved = await flushDraftSave()
      if (!draftSaved || !draftIdRef.current) {
        throw new Error('Mabadiliko ya mwisho hayajahifadhiwa. Hakiki muunganisho kisha jaribu tena.')
      }
      const latestSlots = latestDraftRef.current.slots
      const latestOtherSlots = await loadOtherPublishedSlots(formId, academicYear)
      const latestValidation = validateManualTimetable(allocations, selectedStreamsSorted, latestSlots, latestOtherSlots)
      setOtherPublishedSlots(latestOtherSlots)
      if (latestValidation.errors.length) {
        setError('Ratiba imepata mgongano mpya au taarifa zisizo sahihi. Rekebisha kabla ya Publish.')
        return
      }

      const { data, error: publishError } = await supabase.functions.invoke('mwiseco-admin-api', {
        body: { action: 'publish_timetable', timetable_id: draftIdRef.current },
      })
      if (publishError) throw publishError
      if (!data?.ok) throw new Error(data?.error || 'Imeshindikana kuchapisha ratiba.')
      await loadHistory()
      setNotice('Ratiba imechapishwa rasmi. Matoleo ya zamani ya kidato na mwaka huu yamehamishiwa Archived kwa hatua moja salama.')
    } catch (err) {
      setError(formatError(err, 'Imeshindikana kuchapisha ratiba.'))
    } finally {
      setPublishing(false)
    }
  }

  function renderCell(stream: string, day: number, period: number, printMode = false) {
    const slot = slotsByCell.get(cellKey(stream, day, period))
    const isActivity = slot?.slot_type === 'activity'
    const content = slot ? (
      <div className="flex h-full min-h-[42px] flex-col items-center justify-center gap-0.5 px-1 py-1 text-center">
        <span className="text-[10px] font-extrabold uppercase leading-tight tracking-wide">{isActivity ? (slot.activity_name || slot.subject_name) : getSubjectAbbreviation(slot.subject_name)}</span>
        {isActivity && <span className="text-[8px] font-bold uppercase tracking-wide text-amber-700">Activity</span>}
      </div>
    ) : (
      <div className="flex min-h-[42px] items-center justify-center px-1 text-[10px] text-slate-400">
        {printMode ? '—' : <span className="font-semibold">+ Weka</span>}
      </div>
    )
    if (printMode) return content
    return (
      <button
        type="button"
        onClick={() => openCell(stream, day, period)}
        aria-label={day + ' Period ' + period + ' Stream ' + stream}
        className={
          'h-full min-h-[44px] w-full rounded-sm transition hover:ring-2 hover:ring-inset hover:ring-blue-500 ' +
          (slot
            ? isActivity ? 'bg-amber-50 text-slate-800' : 'bg-white text-slate-900'
            : 'border border-dashed border-slate-200 bg-white text-slate-400 hover:bg-blue-50')
        }
      >
        {content}
      </button>
    )
  }

  function renderPeriodCell(stream: string, day: number, period: number, periodSection: typeof PERIODS, printMode = false) {
    const slot = slotsByCell.get(cellKey(stream, day, period))
    if (slot?.slot_type === 'activity' && slot.activity_group_id) {
      const members = slots.filter(item => item.activity_group_id === slot.activity_group_id)
      const groupStreams = [...new Set(members.map(item => item.stream))]
        .filter(item => selectedStreamsSorted.includes(item))
        .sort(streamSort)
      const groupPeriods = [...new Set(members.map(item => item.period_no))]
        .filter(number => periodSection.some(periodItem => periodItem.number === number))
      const streamRuns: string[][] = []
      for (const item of groupStreams) {
        const last = streamRuns[streamRuns.length - 1]
        const previousIndex = last?.length ? selectedStreamsSorted.indexOf(last[last.length - 1]) : -2
        if (!last || selectedStreamsSorted.indexOf(item) !== previousIndex + 1) streamRuns.push([item])
        else last.push(item)
      }
      const streamRun = streamRuns.find(run => run.includes(stream)) || [stream]
      const periodRun = periodSection.filter(item => groupPeriods.includes(item.number)).map(item => item.number)
      if (stream !== streamRun[0] || period !== periodRun[0]) return null
      const label = slot.activity_name || slot.subject_name
      const boxWidth = periodRun.length * 94
      const boxHeight = streamRun.length * 44
      const inset = Math.min(18, Math.max(14, Math.min(boxWidth, boxHeight) * 0.1))
      const textStartX = inset
      const textStartY = boxHeight - inset
      const textEndX = boxWidth - inset
      const textEndY = inset
      const diagonalLength = Math.hypot(textEndX - textStartX, textStartY - textEndY)
      const diagonalAngle = -Math.atan2(textStartY - textEndY, textEndX - textStartX) * 180 / Math.PI
      const readableFontSize = Math.min(19, Math.max(12, diagonalLength / Math.max(label.length * 0.62, 1)))
      return (
        <td key={period} rowSpan={streamRun.length} colSpan={periodRun.length}
          className="relative min-w-[94px] overflow-hidden border-0 bg-[#fff7df] p-0 align-middle">
          <button
            type="button"
            onClick={() => !printMode && openCell(streamRun[0], day, periodRun[0])}
            disabled={printMode}
            aria-label={'Hariri kipindi maalumu: ' + label}
            className="relative block h-full min-h-[44px] w-full overflow-hidden bg-[#fff7df] text-left hover:bg-amber-100 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-amber-500 disabled:cursor-default"
            style={{ minHeight: Math.max(44, streamRun.length * 44) + 'px' }}
          >
            <svg
              viewBox={'0 0 ' + boxWidth + ' ' + boxHeight}
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 h-full w-full"
              aria-hidden="true"
            >
              <text
                x={textStartX}
                y={textStartY}
                transform={'rotate(' + diagonalAngle + ' ' + textStartX + ' ' + textStartY + ')'}
                textAnchor="start"
                fontFamily="'Roboto Condensed', 'Arial Narrow', Roboto, Arial, sans-serif"
                fontSize={Math.min(18, Math.max(14, readableFontSize))}
                fontWeight="600"
                letterSpacing="0.15"
                textLength={diagonalLength * 0.94}
                lengthAdjust="spacingAndGlyphs"
                fill="#172b45"
              >{label}</text>
            </svg>
          </button>
        </td>
      )
    }
    return (
      <td key={period} className="min-w-[94px] border border-slate-300 p-0 align-middle">
        {renderCell(stream, day, period, printMode)}
      </td>
    )
  }

  function renderGrid(printMode = false) {
    return (
      <div className={printMode ? 'timetable-print-grid' : 'overflow-x-auto rounded-xl border border-slate-300 bg-white'}>
        <table className={printMode ? 'w-full border-collapse text-center' : 'min-w-[1500px] w-full border-collapse text-center'}>
          <thead>
            <tr className="bg-[#102b4e] text-white">
              <th className="border border-slate-500 px-2 py-3 text-[10px] font-extrabold">DAY</th>
              <th className="border border-slate-500 px-2 py-3 text-[10px] font-extrabold">STREAM</th>
              {PERIODS.slice(0, 4).map(period => (
                <th key={period.number} className="border border-slate-500 px-1 py-2 text-[9px] font-bold">
                  <div>PERIOD {period.number}</div><div className="mt-1 font-medium">{period.label}</div>
                </th>
              ))}
              <th className="border border-slate-500 bg-[#f5efd9] px-1 py-2 text-[9px] font-extrabold text-slate-800">BREAK<br/>10:20–10:50</th>
              {PERIODS.slice(4, 8).map(period => (
                <th key={period.number} className="border border-slate-500 px-1 py-2 text-[9px] font-bold">
                  <div>PERIOD {period.number}</div><div className="mt-1 font-medium">{period.label}</div>
                </th>
              ))}
              <th className="border border-slate-500 bg-[#f5efd9] px-1 py-2 text-[9px] font-extrabold text-slate-800">LUNCH<br/>13:30–14:10</th>
              {PERIODS.slice(8, 10).map(period => (
                <th key={period.number} className="border border-slate-500 px-1 py-2 text-[9px] font-bold">
                  <div>PERIOD {period.number}</div><div className="mt-1 font-medium">{period.label}</div>
                </th>
              ))}
              <th className="border border-slate-500 px-2 py-2 text-[9px] font-extrabold">AFTER-CLASS<br/>ACTIVITY</th>
            </tr>
          </thead>
          <tbody>
            {SCHOOL_DAYS.map(day => selectedStreamsSorted.map((stream, streamIndex) => (
              <tr key={day.id + '-' + stream} className={streamIndex === 0 ? 'border-t-2 border-t-[#bf9a48]' : ''}>
                {streamIndex === 0 && (
                  <th rowSpan={selectedStreamsSorted.length} className="min-w-[82px] border border-slate-500 bg-[#173c65] px-2 text-[10px] font-extrabold text-white">
                    {day.label}
                  </th>
                )}
                <th className="border border-slate-300 bg-[#e8eef6] px-2 py-1.5 text-[10px] font-extrabold text-[#102b4e]">{stream}</th>
                {PERIODS.slice(0, 4).map(period => renderPeriodCell(stream, day.id, period.number, PERIODS.slice(0, 4), printMode))}
                {streamIndex === 0 && (
                  <td rowSpan={selectedStreamsSorted.length} className="border border-slate-400 bg-[#f7f0dc] px-1 py-2 text-[9px] font-extrabold leading-tight tracking-wide text-slate-700 [writing-mode:vertical-rl] rotate-180">
                    SHARED BREAK
                  </td>
                )}
                {PERIODS.slice(4, 8).map(period => renderPeriodCell(stream, day.id, period.number, PERIODS.slice(4, 8), printMode))}
                {streamIndex === 0 && (
                  <td rowSpan={selectedStreamsSorted.length} className="border border-slate-400 bg-[#f7f0dc] px-1 py-2 text-[9px] font-extrabold leading-tight tracking-wide text-slate-700 [writing-mode:vertical-rl] rotate-180">
                    SHARED LUNCH
                  </td>
                )}
                {PERIODS.slice(8, 10).map(period => renderPeriodCell(stream, day.id, period.number, PERIODS.slice(8, 10), printMode))}
                <td className="min-w-[125px] border border-slate-300 p-0 align-middle">
                  {renderCell(stream, day.id, AFTER_CLASS_PERIOD, printMode)}
                </td>
              </tr>
            )))}
          </tbody>
        </table>
      </div>
    )
  }

  async function deleteDraft(row: TimetableRow) {
    if (row.status !== 'draft') return
    if (!window.confirm('Una uhakika unataka kufuta Draft hii pamoja na vipindi vyake vyote?')) return
    setError('')
    try {
      const { data, error: deleteError } = await supabase.functions.invoke('mwiseco-admin-api', {
        body: { action: 'delete_timetable_draft', timetable_id: row.id },
      })
      if (deleteError) throw deleteError
      if (!data?.ok) throw new Error(data?.error || 'Imeshindikana kufuta Draft.')
      if (savedId === row.id) resetEditor()
      await loadHistory()
      setNotice('Draft imefutwa pamoja na vipindi vyake vyote.')
    } catch (err) { setError(formatError(err, 'Imeshindikana kufuta Draft.')) }
  }

  function exportPdf() {
    if (!editorReady) return
    window.print()
  }

  function exportExcel() {
    if (!editorReady || !selectedForm) return
    const rows: Array<Array<string | number>> = []
    const streamCount = selectedStreamsSorted.length
    const totalColumns = 15
    rows.push(['MWISHO WA SHAMBA SECONDARY SCHOOL'])
    rows.push(['ACADEMIC MASTER TIMETABLE', selectedForm.name.toUpperCase(), academicYear, 'WORKING DRAFT'])
    rows.push(['WEEK: MONDAY - FRIDAY', 'STREAMS: ' + selectedStreamsSorted.join(', '), 'FORMAT: One page per form'])
    rows.push(['DAY', 'STREAM', 'PERIOD 1', 'PERIOD 2', 'PERIOD 3', 'PERIOD 4', 'BREAK 10:20-10:50', 'PERIOD 5', 'PERIOD 6', 'PERIOD 7', 'PERIOD 8', 'LUNCH 13:30-14:10', 'PERIOD 9', 'PERIOD 10', 'AFTER-CLASS ACTIVITY'])

    const merges: XLSX.Range[] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: totalColumns - 1 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 1 } },
      { s: { r: 1, c: 2 }, e: { r: 1, c: 3 } },
      { s: { r: 2, c: 0 }, e: { r: 2, c: 1 } },
    ]
    let currentRow = 4
    for (const day of SCHOOL_DAYS) {
      for (let index = 0; index < streamCount; index++) {
        const stream = selectedStreamsSorted[index]
        const row: Array<string | number> = Array(totalColumns).fill('')
        row[0] = index === 0 ? day.label : ''
        row[1] = stream
        const writeSlot = (column: number, period: number) => {
          const slot = slotsByCell.get(cellKey(stream, day.id, period))
          row[column] = slot
            ? (slot.slot_type === 'activity' ? (slot.activity_name || slot.subject_name) : getSubjectAbbreviation(slot.subject_name))
            : ''
        }
        writeSlot(2, 1)
        writeSlot(3, 2)
        writeSlot(4, 3)
        writeSlot(5, 4)
        row[6] = index === 0 ? 'SHARED BREAK' : ''
        writeSlot(7, 5)
        writeSlot(8, 6)
        writeSlot(9, 7)
        writeSlot(10, 8)
        row[11] = index === 0 ? 'SHARED LUNCH' : ''
        writeSlot(12, 9)
        writeSlot(13, 10)
        writeSlot(14, AFTER_CLASS_PERIOD)
        rows.push(row)
        if (index === 0 && streamCount > 1) {
          merges.push({ s: { r: currentRow, c: 0 }, e: { r: currentRow + streamCount - 1, c: 0 } })
          merges.push({ s: { r: currentRow, c: 6 }, e: { r: currentRow + streamCount - 1, c: 6 } })
          merges.push({ s: { r: currentRow, c: 11 }, e: { r: currentRow + streamCount - 1, c: 11 } })
        }
        currentRow++
      }
    }

    const sheet = XLSX.utils.aoa_to_sheet(rows)
    sheet['!merges'] = merges
    sheet['!cols'] = [
      { wch: 15 }, { wch: 8 },
      { wch: 21 }, { wch: 21 }, { wch: 21 }, { wch: 21 },
      { wch: 12 },
      { wch: 21 }, { wch: 21 }, { wch: 21 }, { wch: 21 },
      { wch: 12 },
      { wch: 21 }, { wch: 21 }, { wch: 28 },
    ]
    sheet['!rows'] = [{ hpt: 26 }, { hpt: 22 }, { hpt: 20 }, { hpt: 28 }]
      .concat(Array(rows.length - 4).fill({ hpt: 38 }))
    sheet['!freeze'] = { xSplit: 2, ySplit: 4, topLeftCell: 'C5', activePane: 'bottomRight', state: 'frozen' }
    const workbook = XLSX.utils.book_new()
    workbook.Props = {
      Title: 'Mwisho wa Shamba Secondary School Timetable ' + academicYear,
      Subject: selectedForm.name + ' academic timetable',
      Author: 'Mwisho wa Shamba Secondary School',
      CreatedDate: new Date(),
    }
    XLSX.utils.book_append_sheet(workbook, sheet, selectedForm.name.replace(/[^a-z0-9]/gi, '').slice(0, 20) || 'Timetable')
    XLSX.writeFile(
      workbook,
      'MWISECO_TIMETABLE_' + academicYear + '_' + selectedForm.name.replace(/\s+/g, '_').toUpperCase() + '.xlsx',
    )
  }

  const activePeriod = activeCell?.period === AFTER_CLASS_PERIOD
    ? { label: 'After-Class Activity', time: 'Baada ya Period 10' }
    : PERIODS.find(period => period.number === activeCell?.period)
  const existingActiveSlot = activeCell
    ? slotsByCell.get(cellKey(activeCell.stream, activeCell.day, activeCell.period))
    : undefined

  const visibleAllocations = useMemo(() => {
    const query = subjectSearch.trim().toLowerCase()
    return allocations.filter(item => {
      const allowed = expandAllocationStreams(item.streams)
      const canTeachStream = !allowed.length || !activeCell || allowed.includes(activeCell.stream)
      const matches = !query || (item.subject_name + ' ' + item.teacher_name).toLowerCase().includes(query)
      return canTeachStream && matches
    })
  }, [allocations, activeCell, subjectSearch])

  const statusClass = (status: TimetableRow['status']) => ({
    draft: 'bg-amber-50 text-amber-800',
    published: 'bg-emerald-50 text-emerald-800',
    archived: 'bg-slate-100 text-slate-600',
  }[status])

  return (
    <AppLayout>
      <style>{'@media print { @page { size: A3 landscape; margin: 7mm; } body * { visibility: hidden !important; } #timetable-print-view, #timetable-print-view * { visibility: visible !important; } #timetable-print-view { display: block !important; position: absolute; inset: 0; width: 100%; background: #fff; color: #111827; } #timetable-print-view table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 6.4pt; } #timetable-print-view th, #timetable-print-view td { border: .5pt solid #64748b; padding: 2pt 1pt; vertical-align: middle; overflow-wrap: anywhere; } #timetable-print-view th { print-color-adjust: exact; -webkit-print-color-adjust: exact; } #timetable-print-view .timetable-print-grid { overflow: visible !important; } #timetable-print-view .timetable-print-grid table { min-width: 0 !important; } #timetable-print-view .timetable-print-grid th, #timetable-print-view .timetable-print-grid td { min-width: 0 !important; } #timetable-print-view .timetable-print-grid td > div { min-height: 26pt !important; } #timetable-print-view .timetable-print-grid span { font-size: 6pt !important; } #timetable-print-view .timetable-print-grid tr { break-inside: avoid; } .no-print { display: none !important; } }'}</style>

      <div id="timetable-print-view" className="hidden">
        <header className="mb-2 flex items-center border border-[#c5a65a]">
          <div className="flex h-[58px] w-[76px] items-center justify-center border-r border-slate-300 p-1">
            <img src="/logo.png" alt="School logo" className="h-full w-full object-contain" />
          </div>
          <div className="flex-1 bg-[#102b4e] px-4 py-3 text-white">
            <h1 className="text-lg font-extrabold tracking-wide">MWISHO WA SHAMBA SECONDARY SCHOOL</h1>
            <p className="mt-1 text-[8px] uppercase tracking-widest text-blue-100">Academic Master Timetable · {selectedForm?.name || ''}</p>
          </div>
          <div className="w-[145px] bg-[#f7f0dc] px-3 py-2 text-center text-[#102b4e]">
            <p className="text-xl font-extrabold">{academicYear}</p>
            <p className="text-[8px] font-bold uppercase">Academic Year</p>
            <p className="text-[8px] font-bold uppercase">{savedId ? 'Saved Draft' : 'Working Draft'}</p>
          </div>
        </header>
        <div className="mb-1 flex justify-between border border-slate-200 bg-slate-100 px-2 py-1 text-[8px]">
          <span><strong>WEEK:</strong> MONDAY - FRIDAY</span>
          <span><strong>STREAMS:</strong> {selectedStreamsSorted.join(', ')}</span>
          <span><strong>FORMAT:</strong> One page per form</span>
        </div>
        {renderGrid(true)}
        <div className="mt-2 flex items-center justify-between border border-slate-200 px-2 py-1 text-[8px]">
          <span>■ TEACHER CLASH - requires timetable review</span>
          <span>■ SPECIAL ACTIVITY / ALLOCATION CONFIRMATION</span>
          <span>Day labels, streams and lesson cells grouped from the selected form timetable.</span>
        </div>
        <p className="mt-2 text-[8px] text-slate-500">
          DOCUMENT STATUS: {savedId ? 'Saved Draft' : 'Working Draft'} for academic review. Check warnings before approving as the final official timetable.
        </p>
        <footer className="mt-3 flex justify-between border-t border-[#c5a65a] pt-1 text-[8px] text-slate-500">
          <span>MWISHO WA SHAMBA SECONDARY SCHOOL · {academicYear} ACADEMIC TIMETABLE · {selectedForm?.name || ''}</span>
          <span>PAGE 1</span>
        </footer>
      </div>

      <div className="no-print mx-auto max-w-[1600px] space-y-5 pb-10">
        <header className="overflow-hidden rounded-3xl bg-[#102b4e] px-5 py-6 text-white shadow-xl sm:px-7">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-300">Academic Management · {academicYear}</p>
              <h1 className="mt-2 text-3xl font-extrabold tracking-tight">Manual Timetable Builder</h1>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-blue-100">
                Tengeneza ratiba kwa kubofya kila kisanduku na kuchagua somo au shughuli. Mfumo utakagua migongano wakati unaendelea kupanga.
              </p>
            </div>
            <button onClick={resetEditor} className="rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/15">
              Anza ratiba mpya
            </button>
          </div>
        </header>

        {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}
        {notice && <div role="status" className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">{notice}</div>}

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-4">
            <h2 className="text-lg font-bold text-slate-900">1. Chagua kidato na mikondo</h2>
            <p className="mt-1 text-sm text-slate-500">Mikondo ya kawaida imechaguliwa awali kulingana na kiolezo cha 2027. Unaweza kubadilisha uchaguzi.</p>
          </div>
          <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_160px]">
            <label className="block">
              <span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-600">Kidato</span>
              <select value={formId} onChange={event => chooseForm(event.target.value)} className="w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm outline-none focus:border-blue-500">
                <option value="">Chagua kidato...</option>
                {forms.map(form => <option key={form.id} value={form.id}>{form.name}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-600">Mwaka</span>
              <input value={academicYear} onChange={event => setAcademicYear(event.target.value)} inputMode="numeric" maxLength={4} className="w-full rounded-xl border border-slate-300 px-3 py-3 text-sm outline-none focus:border-blue-500" />
            </label>
          </div>
          <div className="mt-4">
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-600">Mikondo itakayoonekana (2–10)</p>
            <div className="flex flex-wrap gap-2">
              {STREAM_LABELS.map(stream => (
                <label key={stream} className={'flex cursor-pointer items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-bold transition ' + (selectedStreams.includes(stream) ? 'border-blue-700 bg-blue-700 text-white' : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50')}>
                  <input type="checkbox" checked={selectedStreams.includes(stream)} onChange={() => toggleStream(stream)} className="accent-blue-700" />
                  Stream {stream}
                </label>
              ))}
            </div>
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button disabled={starting || loading || !formId || selectedStreams.length < 2 || selectedStreams.length > 10} onClick={() => void startNewTimetable()} className="rounded-xl bg-[#102b4e] px-5 py-3 text-sm font-bold text-white hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-50">
              {starting ? 'Inafungua...' : 'Fungua timetable tupu'}
            </button>
            <span className="text-xs text-slate-500">{loading ? 'Inapakia taarifa...' : 'Chagua mikondo 2 hadi 10. Unaweza kuibadilisha wakati wowote; mabadiliko yatahifadhiwa kiotomatiki.'}</span>
          </div>

          <div className="mt-6 rounded-2xl border border-blue-200 bg-blue-50/60 p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h3 className="text-base font-extrabold text-[#102b4e]">Tengeneza Timetable kwa Kutumia Excel</h3>
                <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-600">
                  Pakia Excel ya mwaka uliopita. Excel itatumika kutambua kidato, mikondo, siku na nafasi za vipindi pekee. Majina ya masomo na walimu yatachukuliwa Teacher Allocation ya Supabase, na mfumo utajaza nafasi huru kwa jozi za vipindi vinavyofuatana bila kuvuka Break/Lunch. Mwaka utabadilishwa kuwa {academicYear}.
                </p>
              </div>
              <label className="inline-flex cursor-pointer items-center justify-center rounded-xl bg-[#102b4e] px-4 py-3 text-sm font-bold text-white hover:bg-blue-900">
                {readingExcel ? 'Inasoma Excel...' : 'Chagua Excel'}
                <input
                  type="file"
                  accept=".xlsx,.xls"
                  disabled={readingExcel || importingExcel}
                  className="sr-only"
                  onChange={event => {
                    const file = event.target.files?.[0]
                    if (file) void handleExcelUpload(file)
                    event.currentTarget.value = ''
                  }}
                />
              </label>
            </div>
            {excelImportPreview && (
              <div className="mt-4 rounded-xl border border-blue-200 bg-white p-4">
                <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm font-bold text-slate-900">{excelImportPreview.fileName}</p>
                  <p className="text-xs text-slate-500">Mwaka wa Excel: {excelImportPreview.sourceYear || 'Haujulikani'} → Mwaka mpya: {academicYear}</p>
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                  {excelImportPreview.forms.map(item => (
                    <div key={item.formKey} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <p className="text-sm font-extrabold text-[#102b4e]">{item.sheetName}</p>
                      <p className="mt-1 text-xs text-slate-600">Mikondo: {item.streams.join(', ')}</p>
                      <p className="mt-1 text-xs text-slate-600">Masomo: {item.lessonCount} · Shughuli: {item.activityCount}</p>
                      <p className="mt-1 text-xs text-slate-600">Nafasi huru: {item.freeCellCount} · Jozi zinazowezekana: {item.doublePeriodPairs.length}</p>
                    </div>
                  ))}
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={importingExcel || readingExcel || loading || !/^20\d{2}$/.test(academicYear)}
                    onClick={() => void importExcelDrafts()}
                    className="rounded-xl bg-emerald-700 px-5 py-3 text-sm font-bold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {importingExcel ? 'Inaingiza vidato...' : 'Ingiza vidato vyote vilivyopatikana'}
                  </button>
                  <button type="button" disabled={importingExcel} onClick={() => setExcelImportPreview(null)} className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50">
                    Ondoa Excel
                  </button>
                </div>
                <p className="mt-3 text-xs leading-5 text-slate-500">
                  Mfumo hauhifadhi majina ya masomo kutoka Excel. Kila somo lazima lipatikane kwenye Teacher Allocation ya mwaka uliochagua; vipindi vipya vinaongezwa kwa jozi mbili zilizo wazi na zenye kufuatana. Break na Lunch hazivukiwi.
                </p>
              </div>
            )}
          </div>
        </section>

        {editorReady && (
          <>
            <section className="grid gap-3 sm:grid-cols-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <p className="text-xs text-slate-500">Masomo yaliyopangwa</p>
                <p className="mt-1 text-2xl font-extrabold text-[#102b4e]">{lessonCount}</p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <p className="text-xs text-slate-500">Shughuli maalumu</p>
                <p className="mt-1 text-2xl font-extrabold text-amber-700">{activityCount}</p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <p className="text-xs text-slate-500">Visanduku vilivyo wazi</p>
                <p className="mt-1 text-2xl font-extrabold text-slate-700">{blankCount}</p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <p className="text-xs text-slate-500">Migongano ya walimu</p>
                <p className={'mt-1 text-2xl font-extrabold ' + (validation.errors.length ? 'text-red-700' : 'text-emerald-700')}>{validation.errors.length}</p>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
              <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">2. Panga ratiba kwa kubofya kila kisanduku</h2>
                  <p className="mt-1 text-sm text-slate-500">
                    {selectedForm?.name} · Mikondo {selectedStreamsSorted.join(', ')} · {academicYear}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-lg bg-slate-100 px-3 py-2">Vipindi maalumu: Excel 2026</span>
                  <span className="rounded-lg bg-amber-50 px-3 py-2 text-amber-800">Break na Lunch: pamoja</span>
                  <button
                    type="button"
                    disabled={!allocations.length}
                    onClick={openSubjectGenerator}
                    className="rounded-lg bg-[#102b4e] px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-40"
                  >Generate by Using Teacher Allocation</button>
                </div>
              </div>
              {renderGrid(false)}
              <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-500">
                <span>■ Somo na mwalimu</span>
                <span className="text-amber-700">■ Shughuli maalumu</span>
                <span>— Bado hakuna kilichopangwa</span>
                <span>Bonyeza kisanduku kuhariri au kufuta.</span>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">3. Ukaguzi, kuhifadhi na kupakua</h2>
                  <p className="mt-1 text-sm text-slate-500">Warnings zinahitaji kukaguliwa. Migongano ya mwalimu inazuia Publish. Kwa PDF, chagua “Save as PDF” kwenye dirisha la kuchapisha.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button onClick={exportExcel} className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-sm font-bold text-emerald-800 hover:bg-emerald-100">Pakua Excel</button>
                  <button onClick={exportPdf} className="rounded-xl border border-red-300 bg-red-50 px-4 py-2.5 text-sm font-bold text-red-800 hover:bg-red-100">Pakua PDF</button>
                  <span className="rounded-xl bg-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-700">{saving ? 'Inahifadhi...' : savedId ? 'Imehifadhiwa kiotomatiki' : 'Inasubiri kuhifadhi...'}</span>
                  <button disabled={publishing || saving || !savedId || !slots.length || validation.errors.length > 0} onClick={() => void publish()} className="rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-40">{publishing ? 'Inachapisha...' : 'Publish Timetable'}</button>
                </div>
              </div>

              {validation.errors.length > 0 && (
                <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4">
                  <h3 className="font-bold text-red-900">Makosa yanayozuia Publish ({validation.errors.length})</h3>
                  <ul className="mt-2 max-h-64 list-disc space-y-1 overflow-y-auto pl-5 text-sm text-red-800">
                    {validation.errors.map((item, index) => <li key={'error-' + index}>{item}</li>)}
                  </ul>
                </div>
              )}
              {validation.warnings.length > 0 && (
                <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
                  <h3 className="font-bold text-amber-900">Warnings za kukagua ({validation.warnings.length})</h3>
                  <ul className="mt-2 max-h-72 list-disc space-y-1 overflow-y-auto pl-5 text-sm text-amber-900">
                    {validation.warnings.map((item, index) => <li key={'warning-' + index}>{item}</li>)}
                  </ul>
                </div>
              )}
              {!validation.errors.length && !validation.warnings.length && (
                <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                  Hakuna mgongano wa mwalimu au warning iliyogunduliwa kwenye ratiba hii.
                </div>
              )}
              {unlinkedTeachers.length > 0 && (
                <p className="mt-3 text-xs text-slate-500">
                  Walimu ambao bado hawajaunganishwa na Teacher App: {unlinkedTeachers.join(' · ')}. Majina yao yataonekana kwenye ratiba, lakini kuonyesha ratiba binafsi kwa akaunti za walimu kutahitaji Teacher Profile ID.
                </p>
              )}
              {savedId && <p className="mt-3 text-xs text-slate-500">Saved Draft ID: {savedId}</p>}
            </section>
          </>
        )}

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Ratiba zilizohifadhiwa</h2>
              <p className="mt-1 text-sm text-slate-500">Fungua Draft ili kuendelea kuhariri.</p>
            </div>
            <button onClick={() => void loadHistory().catch(err => setError(formatError(err, 'Imeshindikana kusasisha historia.')))} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-600">Refresh</button>
          </div>
          {history.length ? (
            <div className="space-y-2">
              {history.map(row => {
                const form = forms.find(item => item.id === row.form_id)
                return (
                  <div key={row.id} className="flex flex-col gap-3 rounded-xl border border-slate-200 p-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="font-semibold text-slate-900">{form?.name || 'Kidato'} · {row.academic_year} · Streams {(row.streams || []).join(', ')}</p>
                      <p className="mt-1 text-xs text-slate-500">{new Date(row.created_at).toLocaleString('sw-TZ')}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={'rounded-full px-2.5 py-1 text-xs font-bold ' + statusClass(row.status)}>{row.status === 'draft' ? 'Draft' : row.status === 'published' ? 'Published' : 'Archived'}</span>
                      {row.status === 'draft' && <><button onClick={() => void editDraft(row)} className="rounded-lg bg-blue-50 px-3 py-2 text-xs font-bold text-blue-700 hover:bg-blue-100">Hariri</button><button onClick={() => void deleteDraft(row)} className="rounded-lg bg-red-50 px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-100">Futa Draft</button></>}
                    </div>
                  </div>
                )
              })}
            </div>
          ) : <p className="rounded-xl bg-slate-50 py-8 text-center text-sm text-slate-500">Hakuna ratiba zilizohifadhiwa bado.</p>}
        </section>
      </div>

      {generatorOpen && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/60 p-3 sm:p-6" onMouseDown={event => { if (event.target === event.currentTarget) setGeneratorOpen(false) }}>
          <div role="dialog" aria-modal="true" aria-labelledby="allocation-generator-title" className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <header className="flex items-start justify-between gap-3 bg-[#102b4e] px-5 py-4 text-white">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-amber-300">{selectedForm?.name || 'Kidato'} · {academicYear}</p>
                <h2 id="allocation-generator-title" className="mt-1 text-lg font-extrabold">Generate by Using Teacher Allocation</h2>
                <p className="mt-1 text-xs text-blue-100">Chagua somo na mikondo. Mfumo utajaza nafasi zilizo wazi bila kugusa vipindi maalumu.</p>
              </div>
              <button onClick={() => setGeneratorOpen(false)} className="rounded-lg bg-white/10 px-3 py-2 text-sm font-bold hover:bg-white/20">Funga ✕</button>
            </header>

            <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
              <label className="block">
                <span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-600">Somo kutoka Teacher Allocation</span>
                <select
                  value={generatorAllocationId}
                  onChange={event => chooseGeneratorAllocation(event.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm outline-none focus:border-blue-500"
                >
                  <option value="">Chagua somo...</option>
                  {allocations.map(item => (
                    <option key={item.id} value={item.id}>
                      {item.subject_name} — {item.teacher_name} ({item.periods_per_week ?? '—'} vipindi)
                    </option>
                  ))}
                </select>
              </label>

              {generatorAllocation && (
                <>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <p className="text-xs font-extrabold uppercase tracking-wide text-slate-500">Taarifa za allocation</p>
                    <p className="mt-1 text-sm font-bold text-slate-900">{generatorAllocation.subject_name}</p>
                    <p className="mt-1 text-xs text-slate-600">Mwalimu: {generatorAllocation.teacher_name}</p>
                    <p className="mt-1 text-xs font-semibold text-blue-800">Teacher Allocation: {generatorAllocation.periods_per_week ?? 0} vipindi = {Math.floor(Number(generatorAllocation.periods_per_week || 0) / 2)} vipindi vya ratiba (jozi).</p>
                    {Number(generatorAllocation.periods_per_week || 0) % 2 !== 0 && <p className="mt-1 text-xs font-bold text-red-700">Idadi lazima iwe shufwa ili kupanga kwa jozi. Rekebisha Teacher Allocation kwanza.</p>}
                    <p className="mt-1 text-xs text-slate-600">Jumla ya allocation: {generatorAllocation.periods_per_week ?? '—'} vipindi kwa wiki</p>
                    <p className="mt-1 text-xs text-slate-600">Wigo wa mikondo: {generatorAllowedStreams.length ? generatorAllowedStreams.join(', ') : 'Haujaainishwa — tumia mikondo utakayochagua hapa.'}</p>
                  </div>

                  <div>
                    <p className="mb-2 text-xs font-extrabold uppercase tracking-wide text-slate-700">Chagua mikondo ya kuzalisha</p>
                    <div className="flex flex-wrap gap-2">
                      {selectedStreamsSorted.map(stream => {
                        const allowed = !generatorAllowedStreams.length || generatorAllowedStreams.includes(stream)
                        const checked = generatorStreams.includes(stream)
                        return (
                          <label key={stream} className={'flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-bold ' + (checked ? 'border-blue-700 bg-blue-700 text-white' : 'border-slate-300 bg-white text-slate-600') + (!allowed ? ' opacity-40' : '')}>
                            <input type="checkbox" checked={checked} disabled={!allowed} onChange={() => toggleGeneratorStream(stream)} />
                            Stream {stream}
                          </label>
                        )
                      })}
                    </div>
                  </div>

                  <div className="rounded-xl border border-blue-100 bg-blue-50 p-3">
                    <p className="text-xs font-extrabold uppercase tracking-wide text-blue-900">Vipindi vitakavyopangwa</p>
                    {generatorStreams.length ? (
                      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {generatorStreams.map(stream => {
                          const required = generatorPeriodsByStream[stream] || 0
                          const already = slots.filter(slot => (slot.slot_type || 'lesson') === 'lesson' && slot.allocation_id === generatorAllocation.id && slot.stream === stream).length
                          return (
                            <div key={stream} className="rounded-lg bg-white px-3 py-2">
                              <p className="text-xs font-bold text-slate-700">Stream {stream}</p>
                              <p className="mt-1 text-lg font-extrabold text-[#102b4e]">{Math.max(0, required - already)} <span className="text-xs font-semibold text-slate-500">vipya</span></p>
                              <p className="text-[10px] text-slate-500">{already}/{required} vimepangwa</p>
                            </div>
                          )
                        })}
                      </div>
                    ) : <p className="mt-2 text-sm text-slate-600">Chagua angalau mkondo mmoja.</p>}
                    <p className="mt-3 text-xs leading-5 text-blue-900">Vipindi vya Teacher Allocation vinahesabiwa kwa jozi: vipindi 6 = vipindi 3 vya ratiba, kila kimoja kikiwa na vipindi viwili vinavyofuatana. Hakuna kipindi cha somo kitakachopangwa peke yake. Mfumo hauvuki Break/Lunch, hauingii kwenye shughuli maalumu, na humzuia mwalimu kufundisha mikondo miwili kwa muda mmoja.</p>
                  </div>
                </>
              )}
            </div>

            <footer className="flex flex-wrap justify-end gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3">
              <button onClick={() => setGeneratorOpen(false)} className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700">Ghairi</button>
              <button
                disabled={generatingSubject || !generatorAllocation || !generatorStreams.length}
                onClick={generateSelectedSubject}
                className="rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-40"
              >{generatingSubject ? 'Inazalisha...' : 'Generate Selected Subject'}</button>
            </footer>
          </div>
        </div>
      )}

      {activeCell && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-3 sm:p-6" onMouseDown={event => { if (event.target === event.currentTarget) setActiveCell(null) }}>
          <div role="dialog" aria-modal="true" aria-labelledby="slot-dialog-title" className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <header className="flex items-start justify-between gap-3 bg-[#102b4e] px-5 py-4 text-white">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-amber-300">{SCHOOL_DAYS[activeCell.day - 1]?.label} · STREAM {activeCell.stream}</p>
                <h2 id="slot-dialog-title" className="mt-1 text-lg font-extrabold">{activePeriod?.label || 'Chagua kipengele'}</h2>
                {activeCell.period !== AFTER_CLASS_PERIOD && <p className="mt-1 text-xs text-blue-100">{(activePeriod as { label?: string; start?: string; end?: string } | undefined)?.start} – {(activePeriod as { label?: string; start?: string; end?: string } | undefined)?.end}</p>}
              </div>
              <button onClick={() => setActiveCell(null)} className="rounded-lg bg-white/10 px-3 py-2 text-sm font-bold hover:bg-white/20">Funga ✕</button>
            </header>

            <div className="flex border-b border-slate-200 p-2">
              <button onClick={() => setModalTab('lesson')} className={'flex-1 rounded-lg px-3 py-2.5 text-sm font-bold ' + (modalTab === 'lesson' ? 'bg-blue-700 text-white' : 'text-slate-600 hover:bg-slate-100')}>Chagua somo</button>
              <button onClick={() => setModalTab('activity')} className={'flex-1 rounded-lg px-3 py-2.5 text-sm font-bold ' + (modalTab === 'activity' ? 'bg-amber-600 text-white' : 'text-slate-600 hover:bg-slate-100')}>Shughuli / kipindi maalumu</button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
              {existingActiveSlot && (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Kilichopo sasa</p>
                    <p className="mt-1 text-sm font-bold text-slate-900">{existingActiveSlot.slot_type === 'activity' ? (existingActiveSlot.activity_name || existingActiveSlot.subject_name) : existingActiveSlot.subject_name}</p>
                    {existingActiveSlot.teacher_name && <p className="text-xs text-slate-500">{existingActiveSlot.teacher_name}</p>}
                  </div>
                  <button onClick={() => replaceCell(null)} className="rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-50">Futa kwenye kisanduku</button>
                </div>
              )}

              {modalTab === 'lesson' ? (
                <>
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-600">Tafuta somo au mwalimu</span>
                    <input value={subjectSearch} onChange={event => setSubjectSearch(event.target.value)} placeholder="Mfano: Mathematics au jina la mwalimu" className="w-full rounded-xl border border-slate-300 px-3 py-3 text-sm outline-none focus:border-blue-500" />
                  </label>
                  {visibleAllocations.length ? (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {visibleAllocations.map(allocation => {
                        const allocationStreams = expandAllocationStreams(allocation.streams)
                        return (
                          <button key={allocation.id} onClick={() => chooseLesson(allocation)} className="rounded-xl border border-slate-200 p-3 text-left transition hover:border-blue-400 hover:bg-blue-50">
                            <span className="block text-sm font-extrabold text-[#102b4e]">{allocation.subject_name}</span>
                            <span className="mt-1 block text-xs text-slate-600">{allocation.teacher_name}</span>
                            <span className="mt-2 flex flex-wrap gap-1 text-[10px] text-slate-500">
                              <span className="rounded bg-slate-100 px-1.5 py-1">{allocation.periods_per_week ?? '—'} vipindi/wiki</span>
                              <span className="rounded bg-slate-100 px-1.5 py-1">{allocationStreams.length ? allocationStreams.join(', ') : 'Stream haijaainishwa'}</span>
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  ) : (
                    <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-500">
                      Hakuna somo linalolingana na mkondo huu. Hakiki Teacher Allocation ya kidato hiki.
                    </p>
                  )}
                  <p className="text-xs leading-5 text-slate-500">Masomo yanatoka kwenye Teacher Allocation ya kidato na mwaka uliochagua. Mwalimu asiye na Stream kwenye allocation ataonekana na warning ili Secretary ahakiki.</p>
                </>
              ) : (
                <>
                  <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
                    {activeCell.period !== AFTER_CLASS_PERIOD && <div>
                      <p className="mb-2 text-xs font-extrabold uppercase tracking-wide text-slate-700">Idadi ya vipindi maalumu</p>
                      <div className="flex gap-2">
                        {[1, 2].map(count => <button key={count} onClick={() => setSpecialPeriodCount(count)} className={'rounded-lg px-4 py-2 text-sm font-bold ' + (specialPeriodCount === count ? 'bg-amber-600 text-white' : 'border border-amber-300 bg-white text-slate-700')}>{count} {count === 1 ? 'Kipindi' : 'Vipindi'}</button>)}
                      </div>
                    </div>}
                    <div>
                      <p className="mb-2 text-xs font-extrabold uppercase tracking-wide text-slate-700">Chagua mikondo itakayohusika</p>
                      <div className="flex flex-wrap gap-2">
                        {selectedStreamsSorted.map(stream => <label key={stream} className={'flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-bold ' + (specialStreams.includes(stream) ? 'border-amber-600 bg-amber-100 text-amber-900' : 'border-slate-300 bg-white text-slate-600')}>
                          <input type="checkbox" checked={specialStreams.includes(stream)} onChange={() => toggleSpecialStream(stream)} />
                          Stream {stream}
                        </label>)}
                      </div>
                    </div>
                    <p className="text-xs text-slate-600">Kipindi maalumu kitaunganishwa kwenye mikondo na idadi ya vipindi utakayochagua.</p>
                  </div>
                  {TIMETABLE_ACTIVITIES.filter(group => activeCell.period === AFTER_CLASS_PERIOD ? group.group.includes('baada') : true).map(group => (
                    <div key={group.group}>
                      <h3 className="mb-2 text-xs font-extrabold uppercase tracking-wide text-slate-500">{group.group}</h3>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {group.items.map(item => (
                          <button key={item} onClick={() => chooseActivity(item)} className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-3 text-left text-sm font-bold text-slate-800 hover:border-amber-400 hover:bg-amber-100">
                            {item}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                  <div className="border-t border-slate-200 pt-4">
                    <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-600">Shughuli nyingine (jina la ziada)</label>
                    <div className="flex gap-2">
                      <input value={customActivity} onChange={event => setCustomActivity(event.target.value)} placeholder="Andika jina la shughuli..." className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-3 text-sm outline-none focus:border-amber-500" />
                      <button disabled={!customActivity.trim()} onClick={() => chooseActivity(customActivity)} className="rounded-xl bg-amber-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-40">Weka</button>
                    </div>
                  </div>
                </>
              )}
            </div>
            <footer className="flex justify-end border-t border-slate-200 bg-slate-50 px-4 py-3">
              <button onClick={() => setActiveCell(null)} className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-100">Funga</button>
            </footer>
          </div>
        </div>
      )}
    </AppLayout>
  )
}
