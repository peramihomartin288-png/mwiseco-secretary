export type TeachingAllocation = {
  id: string
  form_id: string
  teacher_profile_id: string | null
  teacher_name: string
  subject_id: string | null
  subject_name: string
  periods_per_week: number | null
  streams: string[] | null
  academic_year: string
}

export type TimetableSlot = {
  id?: string
  timetable_id?: string
  allocation_id: string
  stream: string
  day_of_week: number
  period_no: number
  start_time: string
  end_time: string
  subject_id: string | null
  subject_name: string
  teacher_profile_id: string | null
  teacher_name: string
}

export type PeriodTemplate = { number: number; start: string; end: string; label: string }

export const SCHOOL_DAYS = [
  { id: 1, label: 'Jumatatu', short: 'Jumatatu' },
  { id: 2, label: 'Jumanne', short: 'Jumanne' },
  { id: 3, label: 'Jumatano', short: 'Jumatano' },
  { id: 4, label: 'Alhamisi', short: 'Alhamisi' },
  { id: 5, label: 'Ijumaa', short: 'Ijumaa' },
]

export const PERIODS: PeriodTemplate[] = [
  { number: 1, start: '07:40', end: '08:20', label: '07:40–08:20' },
  { number: 2, start: '08:20', end: '09:00', label: '08:20–09:00' },
  { number: 3, start: '09:00', end: '09:40', label: '09:00–09:40' },
  { number: 4, start: '09:40', end: '10:20', label: '09:40–10:20' },
  { number: 5, start: '10:50', end: '11:30', label: '10:50–11:30' },
  { number: 6, start: '11:30', end: '12:10', label: '11:30–12:10' },
  { number: 7, start: '12:10', end: '12:50', label: '12:10–12:50' },
  { number: 8, start: '12:50', end: '13:30', label: '12:50–13:30' },
  { number: 9, start: '14:10', end: '14:50', label: '14:10–14:50' },
  { number: 10, start: '14:50', end: '15:30', label: '14:50–15:30' },
]

export const STREAM_LABELS = ['A', 'B', 'C', 'D', 'E', 'F']

export function normalizeTeacherName(value: string): string[] {
  return value
    .split(/\s*(?:\/|&|\band\b)\s*/i)
    .map(part => part.trim().toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim())
    .filter(Boolean)
}

export function expandAllocationStreams(values: string[] | null | undefined): string[] {
  const cleaned = (values || []).map(value => String(value).trim().toUpperCase()).filter(value => STREAM_LABELS.includes(value))
  if (cleaned.length === 2) {
    const first = STREAM_LABELS.indexOf(cleaned[0])
    const last = STREAM_LABELS.indexOf(cleaned[1])
    if (first >= 0 && last > first) return STREAM_LABELS.slice(first, last + 1)
  }
  return [...new Set(cleaned)]
}

export function streamLabels(count: number): string[] {
  return STREAM_LABELS.slice(0, Math.max(1, Math.min(6, count)))
}

export function expectedPeriodsByStream(
  allocations: TeachingAllocation[],
  streams: string[],
): { counts: Map<string, number>; warnings: string[] } {
  const counts = new Map<string, number>()
  const warnings: string[] = []
  for (const allocation of allocations) {
    const assigned = expandAllocationStreams(allocation.streams)
    const eligible = assigned.filter(stream => streams.includes(stream))
    const total = Number(allocation.periods_per_week)
    if (!Number.isFinite(total) || total <= 0 || !Number.isInteger(total)) {
      warnings.push(`${allocation.subject_name}: idadi ya vipindi kwa wiki haijawekwa sawa.`)
      continue
    }
    if (!assigned.length || !eligible.length) {
      warnings.push(`${allocation.subject_name}: hakuna mkondo unaolingana na mgao wake (${(allocation.streams || []).join(', ') || 'haujaainishwa'}).`)
      continue
    }
    if (assigned.some(stream => !streams.includes(stream))) {
      const omitted = assigned.filter(stream => !streams.includes(stream))
      warnings.push(`${allocation.subject_name}: Teacher Allocation ina mikondo ${assigned.join(', ')}, lakini ratiba hii imechagua ${streams.join(', ')}. Mikondo ${omitted.join(', ')} haitajumuishwa.`)
    }
    if (total % assigned.length !== 0) {
      const remainder = total % assigned.length
      warnings.push(`${allocation.subject_name}: vipindi ${total} havigawanyiki sawa kwenye mikondo ${assigned.join(', ')}; ${remainder} ya mikondo ya mwanzo itapata kipindi cha ziada.`)
    }
    const base = Math.floor(total / assigned.length)
    const remainder = total % assigned.length
    assigned.forEach((stream, index) => {
      if (!streams.includes(stream)) return
      const value = base + (index < remainder ? 1 : 0)
      counts.set(`${allocation.id}::${stream}`, value)
    })
  }
  return { counts, warnings }
}

export function generateTimetable(
  allocations: TeachingAllocation[],
  streams: string[],
  existingPublishedSlots: TimetableSlot[] = [],
): { slots: TimetableSlot[]; warnings: string[]; expected: Map<string, number> } {
  const { counts: expected, warnings } = expectedPeriodsByStream(allocations, streams)
  const tasks: Array<{ allocation: TeachingAllocation; stream: string; count: number }> = []
  for (const allocation of allocations) {
    for (const stream of streams) {
      const count = expected.get(`${allocation.id}::${stream}`) || 0
      if (count > 0) tasks.push({ allocation, stream, count })
    }
  }

  const slots: TimetableSlot[] = []
  const occupiedCells = new Set<string>()
  const teacherBusy = new Set<string>()
  const subjectDayCount = new Map<string, number>()
  const existing = existingPublishedSlots
  for (const slot of existing) {
    for (const teacher of normalizeTeacherName(slot.teacher_name)) {
      teacherBusy.add(`${teacher}::${slot.day_of_week}::${slot.period_no}`)
    }
  }

  tasks.sort((a, b) => b.count - a.count || a.allocation.teacher_name.localeCompare(b.allocation.teacher_name) || a.allocation.subject_name.localeCompare(b.allocation.subject_name))

  for (const task of tasks) {
    const teachers = normalizeTeacherName(task.allocation.teacher_name)
    if (!teachers.length) {
      warnings.push(`${task.allocation.subject_name}: jina la mwalimu halipo.`)
      continue
    }

    let remaining = task.count
    while (remaining > 0) {
      // Most lessons in the supplied school timetable are taught as double periods.
      // Keep double periods inside a continuous block, never across break or lunch.
      let blockSize = remaining >= 2 ? 2 : 1
      let chosen: { day: number; period: PeriodTemplate; score: number } | undefined

      const findCandidate = (size: number) => {
        const candidates: Array<{ day: number; period: PeriodTemplate; score: number }> = []
        for (let day = 1; day <= 5; day++) {
          for (const period of PERIODS) {
            const secondPeriod = size === 2 ? PERIODS.find(item => item.number === period.number + 1) : undefined
            if (size === 2 && (!secondPeriod || period.number === 4 || period.number === 8)) continue

            const block = size === 2 ? [period, secondPeriod!] : [period]
            const unavailable = block.some(item => {
              const key = `${task.stream}::${day}::${item.number}`
              return occupiedCells.has(key) ||
                teachers.some(teacher => teacherBusy.has(`${teacher}::${day}::${item.number}`))
            })
            if (unavailable) continue

            const countKey = `${task.allocation.id}::${task.stream}::${day}`
            const sameSubjectThatDay = subjectDayCount.get(countKey) || 0
            const score = sameSubjectThatDay * 100 + period.number * 0.01 + day * 0.001
            candidates.push({ day, period, score })
          }
        }
        candidates.sort((a, b) => a.score - b.score)
        return candidates[0]
      }

      chosen = findCandidate(blockSize)
      // If a double period cannot fit, try a single period rather than leaving
      // usable timetable space empty; the weekly-period validator still checks totals.
      if (!chosen && blockSize === 2) {
        blockSize = 1
        chosen = findCandidate(blockSize)
      }
      if (!chosen) {
        warnings.push(`${task.allocation.subject_name} – Mkondo ${task.stream}: vipindi ${task.count - remaining + 1} hadi ${task.count} havikuweza kupangwa bila mgongano wa mwalimu.`)
        break
      }

      const block = blockSize === 2
        ? [chosen.period, PERIODS.find(item => item.number === chosen!.period.number + 1)!]
        : [chosen.period]
      const countKey = `${task.allocation.id}::${task.stream}::${chosen.day}`
      for (const period of block) {
        occupiedCells.add(`${task.stream}::${chosen.day}::${period.number}`)
        for (const teacher of teachers) teacherBusy.add(`${teacher}::${chosen.day}::${period.number}`)
        slots.push({
          allocation_id: task.allocation.id,
          stream: task.stream,
          day_of_week: chosen.day,
          period_no: period.number,
          start_time: period.start,
          end_time: period.end,
          subject_id: task.allocation.subject_id,
          subject_name: task.allocation.subject_name,
          teacher_profile_id: task.allocation.teacher_profile_id,
          teacher_name: task.allocation.teacher_name,
        })
      }
      subjectDayCount.set(countKey, (subjectDayCount.get(countKey) || 0) + blockSize)
      remaining -= blockSize
    }
  }
  slots.sort((a, b) => a.stream.localeCompare(b.stream) || a.day_of_week - b.day_of_week || a.period_no - b.period_no)
  return { slots, warnings, expected }
}

export function validateTimetable(
  allocations: TeachingAllocation[],
  streams: string[],
  slots: TimetableSlot[],
  otherPublishedSlots: TimetableSlot[] = [],
): string[] {
  const issues: string[] = []
  const { counts: expected, warnings } = expectedPeriodsByStream(allocations, streams)
  issues.push(...warnings.filter(warning => !warning.includes('havigawanyiki sawa')))
  for (const [key, required] of expected) {
    const [allocationId, stream] = key.split('::')
    const actual = slots.filter(slot => slot.allocation_id === allocationId && slot.stream === stream).length
    if (actual !== required) {
      const allocation = allocations.find(item => item.id === allocationId)
      issues.push(`${allocation?.subject_name || 'Somo'} – Mkondo ${stream}: vinahitajika vipindi ${required}, vilivyopangwa ${actual}.`)
    }
  }

  const seen = new Map<string, TimetableSlot>()
  for (const slot of slots) {
    for (const teacher of normalizeTeacherName(slot.teacher_name)) {
      const key = `${teacher}::${slot.day_of_week}::${slot.period_no}`
      const previous = seen.get(key)
      if (previous && (previous.stream !== slot.stream || previous.subject_name !== slot.subject_name)) {
        issues.push(`Mgongano: ${slot.teacher_name} amepangiwa ${slot.stream} na ${previous.stream} kwa wakati mmoja (${SCHOOL_DAYS[slot.day_of_week - 1]?.label}, kipindi ${slot.period_no}).`)
      } else {
        seen.set(key, slot)
      }
      const external = otherPublishedSlots.find(item =>
        item.day_of_week === slot.day_of_week &&
        item.period_no === slot.period_no &&
        normalizeTeacherName(item.teacher_name).includes(teacher)
      )
      if (external) {
        issues.push(`Mgongano wa ratiba zilizochapishwa: ${slot.teacher_name} tayari ana kipindi kingine siku ya ${SCHOOL_DAYS[slot.day_of_week - 1]?.label}, kipindi ${slot.period_no}.`)
      }
    }
  }
  return [...new Set(issues)]
}
