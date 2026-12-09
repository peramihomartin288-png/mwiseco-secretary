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

export type SlotType = 'lesson' | 'activity'

export type TimetableSlot = {
  id?: string
  timetable_id?: string
  allocation_id: string | null
  slot_type?: SlotType
  activity_name?: string | null
  activity_group_id?: string | null
  stream: string
  day_of_week: number
  period_no: number
  start_time: string | null
  end_time: string | null
  subject_id: string | null
  subject_name: string
  teacher_profile_id: string | null
  teacher_name: string
}

export type PeriodTemplate = { number: number; start: string; end: string; label: string }

export const SCHOOL_DAYS = [
  { id: 1, label: 'MONDAY', swahili: 'Jumatatu' },
  { id: 2, label: 'TUESDAY', swahili: 'Jumanne' },
  { id: 3, label: 'WEDNESDAY', swahili: 'Jumatano' },
  { id: 4, label: 'THURSDAY', swahili: 'Alhamisi' },
  { id: 5, label: 'FRIDAY', swahili: 'Ijumaa' },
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

export const STREAM_LABELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J']

export const TIMETABLE_ACTIVITIES = [
  {
    group: 'Vipindi maalumu',
    items: ['WEEKLY TEST', 'RELIGION', 'DEBATE', 'MASJID', 'WEEKLY EXAM', 'BIOLOGY PRACTICAL', 'CONSULTATION', 'STUDY PERIOD'],
  },
  {
    group: 'Shughuli za baada ya vipindi',
    items: [
      'ENVIRONMENTAL CLEANLINESS',
      'CLUBS',
      'TRADITIONAL EXHIBITION',
      'TALENTS SHOW / DISCOVERING SCIENCE',
      'GAMES & SPORT',
      'SOCIAL CLUBS',
      'REMEDIAL & GROUP DISCUSSION',
      'CONSULTATION / DISCUSSION',
    ],
  },
]

export function suggestedStreamsForForm(formName: string): string[] {
  const normalized = formName.toLowerCase().replace(/[^a-z0-9]/g, '')
  if (normalized.includes('form1') || normalized.includes('formone') || normalized.includes('kidatocha kwanza')) return ['A', 'B', 'C', 'D', 'E']
  if (normalized.includes('form2') || normalized.includes('formtwo') || normalized.includes('kidatocha pili')) return ['A', 'B', 'C', 'D']
  if (normalized.includes('form3') || normalized.includes('formthree') || normalized.includes('kidatocha tatu')) return ['A', 'B', 'C', 'D']
  if (normalized.includes('form4') || normalized.includes('formfour') || normalized.includes('kidatocha nne')) return ['A', 'B', 'C']
  return ['A', 'B', 'C', 'D', 'E']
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

export function normalizeTeacherName(value: string): string[] {
  return value
    .split(/\s*(?:\/|&|\band\b)\s*/i)
    .map(part => part.trim().toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim())
    .filter(Boolean)
}

export type TimetableValidation = { errors: string[]; warnings: string[] }

export function validateManualTimetable(
  allocations: TeachingAllocation[],
  streams: string[],
  slots: TimetableSlot[],
  otherPublishedSlots: TimetableSlot[] = [],
): TimetableValidation {
  const errors: string[] = []
  const warnings: string[] = []
  const teacherAtTime = new Map<string, TimetableSlot>()

  for (const slot of slots) {
    if ((slot.slot_type || 'lesson') !== 'lesson') continue
    const teachers = normalizeTeacherName(slot.teacher_name)
    for (const teacher of teachers) {
      const key = teacher + '::' + slot.day_of_week + '::' + slot.period_no
      const previous = teacherAtTime.get(key)
      if (previous && previous.stream !== slot.stream) {
        errors.push(
          'Mgongano: ' + slot.teacher_name + ' amepangiwa Stream ' + previous.stream +
          ' na Stream ' + slot.stream + ' kwa wakati mmoja, ' +
          (SCHOOL_DAYS[slot.day_of_week - 1]?.label || 'siku') + ', Period ' + slot.period_no + '.',
        )
      } else {
        teacherAtTime.set(key, slot)
      }

      const external = otherPublishedSlots.find(item =>
        (item.slot_type || 'lesson') === 'lesson' &&
        item.day_of_week === slot.day_of_week &&
        item.period_no === slot.period_no &&
        normalizeTeacherName(item.teacher_name).includes(teacher),
      )
      if (external) {
        errors.push(
          'Mgongano wa ratiba zilizochapishwa: ' + slot.teacher_name +
          ' tayari ana kipindi katika kidato kingine, ' +
          (SCHOOL_DAYS[slot.day_of_week - 1]?.label || 'siku') + ', Period ' + slot.period_no + '.',
        )
      }
    }

    const allocation = allocations.find(item => item.id === slot.allocation_id)
    if (allocation && !(allocation.streams || []).length) {
      warnings.push(allocation.subject_name + ': Teacher Allocation haina mkondo ulioainishwa; hakikisha somo limewekwa kwenye mkondo sahihi.')
    }
  }

  // A subject appearing in every selected stream at exactly the same time is
  // surfaced as a review warning. It is not an error because parallel groups
  // may sometimes be intentional when different teachers are assigned.
  const lessonGroups = new Map<string, Set<string>>()
  for (const slot of slots) {
    if ((slot.slot_type || 'lesson') !== 'lesson') continue
    const key = slot.day_of_week + '::' + slot.period_no + '::' + slot.subject_name.trim().toLowerCase()
    const group = lessonGroups.get(key) || new Set<string>()
    group.add(slot.stream)
    lessonGroups.set(key, group)
  }
  for (const [key, group] of lessonGroups) {
    if (streams.length > 1 && streams.every(stream => group.has(stream))) {
      const [day, period, subject] = key.split('::')
      const dayLabel = SCHOOL_DAYS[Number(day) - 1]?.label || 'siku'
      const displaySubject = slots.find(slot =>
        slot.day_of_week === Number(day) &&
        slot.period_no === Number(period) &&
        slot.subject_name.trim().toLowerCase() === subject,
      )?.subject_name || subject
      warnings.push(
        'Ukaguzi: ' + displaySubject + ' imepangwa kwenye mikondo yote kwa wakati mmoja (' +
        dayLabel + ', Period ' + period + '). Hakiki kama mpangilio huo umekusudiwa.',
      )
    }
  }

  // Compare scheduled totals to Teacher Allocation. Differences are warnings,
  // not blockers, so the Secretary can deliberately leave supervised periods open.
  const usedAllocationIds = new Set(slots.filter(slot => (slot.slot_type || 'lesson') === 'lesson').map(slot => slot.allocation_id).filter(Boolean))
  for (const allocationId of usedAllocationIds) {
    const allocation = allocations.find(item => item.id === allocationId)
    if (!allocation) continue
    const allowed = expandAllocationStreams(allocation.streams)
    if (!allowed.length) continue
    const targetStreams = allowed
    const relevantStreams = targetStreams.filter(stream => streams.includes(stream))
    const actual = slots.filter(slot =>
      (slot.slot_type || 'lesson') === 'lesson' && slot.allocation_id === allocationId,
    ).length
    const total = Number(allocation.periods_per_week)
    if (Number.isFinite(total) && total > 0 && relevantStreams.length > 0 && targetStreams.length > 0) {
      const base = Math.floor(total / targetStreams.length)
      const remainder = total % targetStreams.length
      const expected = relevantStreams.reduce((sum, stream) => {
        const index = targetStreams.indexOf(stream)
        return sum + base + (index >= 0 && index < remainder ? 1 : 0)
      }, 0)
      if (actual !== expected) {
        warnings.push(
          allocation.subject_name + ' (' + allocation.teacher_name + '): kwenye mikondo iliyochaguliwa vinahitajika vipindi ' +
          expected + ', lakini vimepangwa ' + actual + '. Hakiki idadi.',
        )
      }
    }
  }

  return {
    errors: [...new Set(errors)],
    warnings: [...new Set(warnings)],
  }
}
