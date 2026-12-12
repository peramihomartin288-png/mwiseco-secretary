const SUBJECT_ABBREVIATIONS: Record<string, string> = {
  mathematics: 'MATH', math: 'MATH',
  kiswahili: 'KISW',
  english: 'ENG',
  biology: 'BIO',
  chemistry: 'CHEM',
  physics: 'PHY',
  geography: 'GEO',
  history: 'HIST',
  civics: 'CIV',
  edk: 'EDK',
  'basic studies': 'B.STU',
  'book keeping and commerce': 'B&C',
  'bookkeeping and commerce': 'B&C',
  'business and commerce': 'B&C',
};

export function getSubjectAbbreviation(subjectName: string): string {
  const original = String(subjectName || '').trim();
  if (!original) return '';
  const key = original.toLowerCase().replace(/\\s+/g, ' ').replace(/[.]/g, '').trim();
  if (SUBJECT_ABBREVIATIONS[key]) return SUBJECT_ABBREVIATIONS[key];
  if (/^[A-Z0-9.&-]{2,8}$/.test(original)) return original.toUpperCase();
  const words = original.split(/[^\\p{L}\\p{N}]+/u).filter(Boolean);
  if (words.length > 1) return words.map(word => word.slice(0, 1)).join('').toUpperCase();
  return original.slice(0, 4).toUpperCase();
}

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


export type SpecialPeriodTemplate = {
  day_of_week: number
  period_no?: number
  period_nos?: number[]
  activity_name: string
  streams: 'ALL' | string[]
}

const FORM_SPECIAL_PERIODS: Record<string, SpecialPeriodTemplate[]> = {
  form1: [
    { day_of_week: 1, period_no: 11, activity_name: 'WEEKLY TEST', streams: 'ALL' },
    { day_of_week: 2, period_nos: [5, 6], activity_name: 'RELIGION', streams: 'ALL' },
    { day_of_week: 2, period_no: 11, activity_name: 'DEBATE / GENERAL ENVIRONMENTAL CLEANLINESS', streams: 'ALL' },
    { day_of_week: 3, period_no: 11, activity_name: 'CLUBS', streams: 'ALL' },
    { day_of_week: 4, period_no: 11, activity_name: 'WEEKLY TEST / CLUBS', streams: 'ALL' },
    { day_of_week: 5, period_nos: [7, 8], activity_name: 'MASJID', streams: 'ALL' },
    { day_of_week: 5, period_no: 11, activity_name: 'GAMES & SPORTS', streams: 'ALL' },
  ],
  form2: [
    { day_of_week: 1, period_no: 11, activity_name: 'DISCUSSION', streams: 'ALL' },
    { day_of_week: 2, period_no: 11, activity_name: 'DISCUSSION', streams: 'ALL' },
    { day_of_week: 3, period_no: 11, activity_name: 'DISCUSSION', streams: 'ALL' },
    { day_of_week: 4, period_no: 11, activity_name: 'DISCUSSION', streams: 'ALL' },
    { day_of_week: 5, period_nos: [7, 8], activity_name: 'MASJID', streams: 'ALL' },
  ],
  form3: [
    { day_of_week: 5, period_nos: [7, 8], activity_name: 'MASJID', streams: 'ALL' },
  ],
  form4: [
    { day_of_week: 1, period_no: 11, activity_name: 'DISCUSSION', streams: 'ALL' },
    { day_of_week: 2, period_no: 11, activity_name: 'DISCUSSION', streams: 'ALL' },
    { day_of_week: 4, period_no: 11, activity_name: 'DISCUSSION', streams: 'ALL' },
    { day_of_week: 5, period_no: 11, activity_name: 'DISCUSSION', streams: 'ALL' },
    { day_of_week: 5, period_nos: [7, 8], activity_name: 'MASJID', streams: 'ALL' },
  ],
}

function normalizeFormKey(formName: string): string {
  const value = formName.toLowerCase().replace(/[^a-z0-9]/g, '')
  if (value.includes('form1') || value.includes('formone')) return 'form1'
  if (value.includes('form2') || value.includes('formtwo')) return 'form2'
  if (value.includes('form3') || value.includes('formthree')) return 'form3'
  if (value.includes('form4') || value.includes('formfour')) return 'form4'
  return ''
}

/**
 * Templates transcribed from the uploaded 2026 workbook:
 * FORM 1-4 sheets. The workbook has a form-specific after-class activity
 * column; Form 1 also lists two parallel Tuesday activities, kept together
 * as one label because the 2027 timetable has one after-class column. The
 * Religion spans the first two post-break periods in Form 1. Friday
 * Mosque/Masjid blocks are shared across the streams; in this newer
 * timetable they are placed in Periods 7-8 before Lunch.
 */
export function seedSpecialPeriodsFromPreviousYear(
  formName: string,
  streams: string[],
  existingSlots: TimetableSlot[] = [],
): { slots: TimetableSlot[]; added: number; conflicts: string[] } {
  const templates = FORM_SPECIAL_PERIODS[normalizeFormKey(formName)] || []
  const result = [...existingSlots]
  const conflicts: string[] = []
  let added = 0

  for (const template of templates) {
    const targets = template.streams === 'ALL'
      ? [...streams]
      : streams.filter(stream => template.streams.includes(stream))
    const periodNumbers = template.period_nos?.length
      ? template.period_nos
      : template.period_no != null ? [template.period_no] : []
    if (!targets.length || !periodNumbers.length) continue

    const groupId = crypto.randomUUID()
    for (const periodNumber of periodNumbers) {
      for (const stream of targets) {
        const existing = result.find(slot =>
          slot.stream === stream &&
          slot.day_of_week === template.day_of_week &&
          slot.period_no === periodNumber,
        )
        if (existing) {
          const sameActivity = existing.slot_type === 'activity' &&
            (existing.activity_name || existing.subject_name).trim().toLowerCase() === template.activity_name.toLowerCase()
          if (!sameActivity) {
            conflicts.push(
              template.activity_name + ' (' + SCHOOL_DAYS[template.day_of_week - 1]?.label +
              ', Period ' + periodNumber + ', Stream ' + stream +
              ') haikuwekwa kwa sababu kisanduku hicho tayari kina ratiba.',
            )
          } else if (!existing.activity_group_id) {
            existing.activity_group_id = groupId
          }
          continue
        }

        const period = PERIODS.find(item => item.number === periodNumber)
        result.push({
          allocation_id: null,
          slot_type: 'activity',
          activity_name: template.activity_name,
          activity_group_id: groupId,
          stream,
          day_of_week: template.day_of_week,
          period_no: periodNumber,
          start_time: period?.start ?? null,
          end_time: period?.end ?? null,
          subject_id: null,
          subject_name: template.activity_name,
          teacher_profile_id: null,
          teacher_name: '',
        })
        added += 1
      }
    }
  }

  result.sort((a, b) =>
    a.day_of_week - b.day_of_week ||
    STREAM_LABELS.indexOf(a.stream) - STREAM_LABELS.indexOf(b.stream) ||
    a.period_no - b.period_no,
  )
  return { slots: result, added, conflicts: [...new Set(conflicts)] }
}

/** Allocation periods are totals spread across the full eligible stream range. */
export function getAllocationPeriodsByStream(
  allocation: TeachingAllocation,
  selectedStreams: string[],
): Record<string, number> {
  const allowedStreams = expandAllocationStreams(allocation.streams)
  const distributionStreams = allowedStreams.length ? allowedStreams : selectedStreams
  // Teacher Allocation counts single periods; the timetable schedules only
  // double lessons, so six allocated periods become three consecutive pairs.
  const totalPairs = Math.floor(Math.max(0, Number(allocation.periods_per_week) || 0) / 2)
  const basePairs = distributionStreams.length ? Math.floor(totalPairs / distributionStreams.length) : 0
  const remainderPairs = distributionStreams.length ? totalPairs % distributionStreams.length : 0
  const output: Record<string, number> = {}
  for (const stream of selectedStreams) {
    const index = distributionStreams.indexOf(stream)
    const pairs = index < 0 ? 0 : basePairs + (index < remainderPairs ? 1 : 0)
    output[stream] = pairs * 2
  }
  return output
}

export type SubjectGenerationResult = {
  slots: TimetableSlot[]
  added: number
  perStream: Record<string, { required: number; alreadyScheduled: number; added: number }>
  error: string | null
}

/**
 * Greedy but deterministic generator for one selected Teacher Allocation.
 * It protects existing special periods and existing lessons, never places
 * the same teacher in two streams at the same day/period, and prefers pairs
 * of consecutive periods within the same lesson block (it never crosses Break
 * or Lunch). If all requested periods cannot fit, the original grid is kept.
 */
export function generateSubjectFromAllocation(
  allocation: TeachingAllocation,
  targetStreams: string[],
  currentSlots: TimetableSlot[],
  otherPublishedSlots: TimetableSlot[] = [],
): SubjectGenerationResult {
  const requiredByStream = getAllocationPeriodsByStream(allocation, targetStreams)
  const perStream: SubjectGenerationResult['perStream'] = {}
  const teacherIdentities = [
    ...(allocation.teacher_profile_id ? ['profile:' + allocation.teacher_profile_id] : []),
    ...normalizeTeacherName(allocation.teacher_name).map(name => 'name:' + name),
  ]
  const teacherKeys = (slot: TimetableSlot) => [
    ...(slot.teacher_profile_id ? ['profile:' + slot.teacher_profile_id] : []),
    ...normalizeTeacherName(slot.teacher_name).map(name => 'name:' + name),
  ].map(identity => identity + '::' + slot.day_of_week + '::' + slot.period_no)
  const occupiedTeacherTimes = new Set<string>()

  for (const slot of [...currentSlots, ...otherPublishedSlots]) {
    if ((slot.slot_type || 'lesson') !== 'lesson') continue
    for (const key of teacherKeys(slot)) occupiedTeacherTimes.add(key)
  }

  for (const stream of targetStreams) {
    const required = requiredByStream[stream] || 0
    const alreadyScheduled = currentSlots.filter(slot =>
      (slot.slot_type || 'lesson') === 'lesson' &&
      slot.allocation_id === allocation.id &&
      slot.stream === stream,
    ).length
    if (alreadyScheduled % 2 !== 0) {
      return {
        slots: currentSlots,
        added: 0,
        perStream,
        error: allocation.subject_name + ': Stream ' + stream +
          ' ina kipindi cha pekee kisichounganishwa. Rekebisha kiwe jozi ya vipindi vinavyofuatana kabla ya Generate.',
      }
    }
    perStream[stream] = { required, alreadyScheduled, added: 0 }
  }

  const candidateBlocks = [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10]]
  const staged: TimetableSlot[] = [...currentSlots]
  const plannedTeacherTimes = new Set(occupiedTeacherTimes)
  const dayLoad = (stream: string, day: number) => staged.filter(slot =>
    slot.stream === stream && slot.day_of_week === day && (slot.slot_type || 'lesson') === 'lesson',
  ).length
  const teacherDayLoad = (day: number) => [...plannedTeacherTimes].filter(key => Number(key.split('::')[1]) === day).length
  const isCellFree = (stream: string, day: number, period: number) =>
    !staged.some(slot => slot.stream === stream && slot.day_of_week === day && slot.period_no === period)
  const canTeachAt = (day: number, period: number) =>
    teacherIdentities.every(identity => !plannedTeacherTimes.has(identity + '::' + day + '::' + period))
  const makeSlot = (stream: string, day: number, periodNumber: number): TimetableSlot => {
    const period = PERIODS.find(item => item.number === periodNumber)!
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

  const orderedStreams = [...targetStreams].sort((a, b) =>
    STREAM_LABELS.indexOf(a) - STREAM_LABELS.indexOf(b),
  )
  const bandFor = (period: number) => period <= 4 ? 0 : period <= 8 ? 1 : 2
  const streamBandLoad = (stream: string, band: number) => staged.filter(slot =>
    slot.stream === stream &&
    (slot.slot_type || 'lesson') === 'lesson' &&
    bandFor(slot.period_no) === band,
  ).length

  // Allocate one double-period block at a time across streams. This prevents
  // the first stream in the list from consuming all the best early-week slots.
  while (orderedStreams.some(stream =>
    perStream[stream].alreadyScheduled + perStream[stream].added < perStream[stream].required,
  )) {
    const pendingStreams = orderedStreams
      .filter(stream => perStream[stream].alreadyScheduled + perStream[stream].added < perStream[stream].required)
      .sort((a, b) => {
        const aDone = perStream[a].alreadyScheduled + perStream[a].added
        const bDone = perStream[b].alreadyScheduled + perStream[b].added
        return aDone - bDone || STREAM_LABELS.indexOf(a) - STREAM_LABELS.indexOf(b)
      })

    let placedThisRound = false
    for (const stream of pendingStreams) {
      const pairs: Array<{ day: number; first: number; second: number; score: number }> = []
      for (let day = 1; day <= 5; day++) {
        for (const block of candidateBlocks) {
          for (let index = 0; index < block.length - 1; index++) {
            const first = block[index]
            const second = block[index + 1]
            if (!isCellFree(stream, day, first) || !isCellFree(stream, day, second)) continue
            if (!canTeachAt(day, first) || !canTeachAt(day, second)) continue

            const load = dayLoad(stream, day)
            const bandLoad = streamBandLoad(stream, bandFor(first))
            const adjacentDayLoad = Math.abs(dayLoad(stream, Math.max(1, day - 1)) - dayLoad(stream, Math.min(5, day + 1)))
            // Strongly prefer less-used days and time bands, then balance the
            // teacher's weekly spread. This encourages morning, post-break,
            // and post-lunch lessons instead of repeatedly choosing P1/P2.
            const score =
              load * 100 +
              bandLoad * 35 +
              adjacentDayLoad * 4 +
              teacherDayLoad(day) * 2 +
              day * 0.01 +
              first * 0.001
            pairs.push({ day, first, second, score })
          }
        }
      }
      pairs.sort((a, b) => a.score - b.score)
      const best = pairs[0]
      if (!best) continue

      staged.push(makeSlot(stream, best.day, best.first), makeSlot(stream, best.day, best.second))
      for (const identity of teacherIdentities) {
        plannedTeacherTimes.add(identity + '::' + best.day + '::' + best.first)
        plannedTeacherTimes.add(identity + '::' + best.day + '::' + best.second)
      }
      perStream[stream].added += 2
      placedThisRound = true
    }

    if (!placedThisRound) break
  }

  for (const stream of orderedStreams) {
    const finalScheduled = perStream[stream].alreadyScheduled + perStream[stream].added
    if (finalScheduled < perStream[stream].required) {
      return {
        slots: currentSlots,
        added: 0,
        perStream,
        error: allocation.subject_name + ': hakuna nafasi za kutosha kwa Stream ' + stream +
          '. Vipindi vinavyohitajika: ' + perStream[stream].required +
          ', vilivyopangwa/kuongezwa: ' + finalScheduled + '.',
      }
    }
  }

  return {
    slots: staged.sort((a, b) =>
      a.day_of_week - b.day_of_week ||
      STREAM_LABELS.indexOf(a.stream) - STREAM_LABELS.indexOf(b.stream) ||
      a.period_no - b.period_no,
    ),
    added: Object.values(perStream).reduce((sum, item) => sum + item.added, 0),
    perStream,
    error: null,
  }
}

export function normalizeTeacherName(value: string): string[] {
  return value
    .split(/\s*(?:\/|&|\band\b)\s*/i)
    .map(part => part.trim().toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim())
    .filter(Boolean)
}

export function getConsecutivePeriodNumbers(startPeriod: number, count: number): number[] {
  if (!Number.isInteger(startPeriod) || !Number.isInteger(count) || count < 1) return []
  const selected: number[] = []
  let previous: PeriodTemplate | undefined
  for (let offset = 0; offset < count; offset++) {
    const current = PERIODS.find(period => period.number === startPeriod + offset)
    if (!current || (previous && previous.end !== current.start)) return []
    selected.push(current.number)
    previous = current
  }
  return selected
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
  const allocationById = new Map(allocations.map(allocation => [allocation.id, allocation]))
  const seenCells = new Set<string>()
  const teacherIdentities = (slot: TimetableSlot) => [
    ...(slot.teacher_profile_id ? ['profile:' + slot.teacher_profile_id] : []),
    ...normalizeTeacherName(slot.teacher_name).map(name => 'name:' + name),
  ]
  const dayLabel = (day: number) => SCHOOL_DAYS[day - 1]?.label || 'siku'

  for (const slot of slots) {
    const kind = slot.slot_type || 'lesson'
    const cell = [slot.stream, slot.day_of_week, slot.period_no].join('::')
    if (!streams.includes(slot.stream)) errors.push('Kipindi cha ' + slot.subject_name + ' kimewekwa kwenye Stream ' + slot.stream + ' ambayo haijachaguliwa.')
    if (!Number.isInteger(slot.day_of_week) || slot.day_of_week < 1 || slot.day_of_week > 5) {
      errors.push('Kuna kipindi chenye siku isiyo sahihi.')
    }
    if (!Number.isInteger(slot.period_no) || slot.period_no < 1 || slot.period_no > 11) {
      errors.push('Kuna kipindi chenye namba isiyo sahihi.')
    }
    if (seenCells.has(cell)) errors.push('Kuna vipindi zaidi ya kimoja kwenye ' + slot.stream + ', ' + dayLabel(slot.day_of_week) + ', Period ' + slot.period_no + '.')
    seenCells.add(cell)

    if (kind === 'activity') {
      if (!String(slot.activity_name || slot.subject_name || '').trim()) errors.push('Kuna shughuli isiyo na jina.')
      if (slot.period_no === 11) continue
      if (!PERIODS.some(period => period.number === slot.period_no)) errors.push('Shughuli ina kipindi kisichotambulika.')
      continue
    }

    if (slot.period_no === 11) {
      errors.push('Somo la kawaida haliwezi kuwekwa kwenye After-class Activity.')
      continue
    }
    if (!slot.allocation_id || !allocationById.has(slot.allocation_id)) {
      errors.push(slot.subject_name + ': somo halijaunganishwa na Teacher Allocation ya mwaka huu.')
    } else {
      const allocation = allocationById.get(slot.allocation_id)!
      const allowed = expandAllocationStreams(allocation.streams)
      if (allowed.length && !allowed.includes(slot.stream)) {
        errors.push(allocation.subject_name + ' haijaidhinishwa kwa Stream ' + slot.stream + ' kwenye Teacher Allocation.')
      }
    }

    const identities = teacherIdentities(slot)
    if (!identities.length) warnings.push(slot.subject_name + ': jina/kitambulisho cha mwalimu hakipo; hakiki Teacher Allocation.')
    for (const identity of identities) {
      const key = identity + '::' + slot.day_of_week + '::' + slot.period_no
      const previous = teacherAtTime.get(key)
      if (previous && previous.stream !== slot.stream) {
        errors.push('Mgongano: ' + slot.teacher_name + ' amepangiwa Stream ' + previous.stream +
          ' na Stream ' + slot.stream + ' kwa wakati mmoja, ' + dayLabel(slot.day_of_week) + ', Period ' + slot.period_no + '.')
      } else if (!previous) {
        teacherAtTime.set(key, slot)
      }

      const external = otherPublishedSlots.find(item => {
        if ((item.slot_type || 'lesson') !== 'lesson' ||
            item.day_of_week !== slot.day_of_week || item.period_no !== slot.period_no) return false
        if (slot.teacher_profile_id && item.teacher_profile_id &&
            slot.teacher_profile_id === item.teacher_profile_id) return true
        const currentNames = normalizeTeacherName(slot.teacher_name)
        const otherNames = normalizeTeacherName(item.teacher_name)
        return currentNames.some(name => otherNames.includes(name))
      })
      if (external) {
        errors.push('Mgongano wa ratiba zilizochapishwa: ' + slot.teacher_name +
          ' tayari ana kipindi katika kidato kingine, ' + dayLabel(slot.day_of_week) + ', Period ' + slot.period_no + '.')
      }
    }
  }

  // A double lesson must be a true adjacent pair in the same stream and day.
  for (const slot of slots) {
    if ((slot.slot_type || 'lesson') !== 'lesson') continue
    const hasPartner = slots.some(other =>
      other !== slot &&
      (other.slot_type || 'lesson') === 'lesson' &&
      other.allocation_id === slot.allocation_id &&
      other.stream === slot.stream &&
      other.day_of_week === slot.day_of_week &&
      (getConsecutivePeriodNumbers(slot.period_no, 2).includes(other.period_no) ||
       getConsecutivePeriodNumbers(other.period_no, 2).includes(slot.period_no)),
    )
    if (!hasPartner) {
      warnings.push(slot.subject_name + ', Stream ' + slot.stream + ', ' + dayLabel(slot.day_of_week) +
        ', Period ' + slot.period_no + ': hakiki kama kipindi hiki kinapaswa kuunganishwa na double period.')
    }
  }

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
      const displaySubject = slots.find(slot => slot.day_of_week === Number(day) &&
        slot.period_no === Number(period) && slot.subject_name.trim().toLowerCase() === subject)?.subject_name || subject
      warnings.push('Ukaguzi: ' + displaySubject + ' imepangwa kwenye mikondo yote kwa wakati mmoja (' +
        dayLabel(Number(day)) + ', Period ' + period + '). Hakiki kama mpangilio huo umekusudiwa.')
    }
  }

  // Check every allocation, including subjects that have not been scheduled at all.
  for (const allocation of allocations) {
    const allowedStreams = expandAllocationStreams(allocation.streams)
    const relevantStreams = (allowedStreams.length ? allowedStreams : streams).filter(stream => streams.includes(stream))
    const requiredByStream = getAllocationPeriodsByStream(allocation, streams)
    const total = Number(allocation.periods_per_week)
    if (Number.isFinite(total) && total > 0 && total % 2 !== 0) {
      warnings.push(allocation.subject_name + ': Teacher Allocation ina vipindi ' + total +
        ' (idadi witiri), lakini generator hupanga double periods. Hakiki mgawanyo wake.')
    }
    for (const stream of relevantStreams) {
      const expected = requiredByStream[stream] || 0
      const actual = slots.filter(slot => (slot.slot_type || 'lesson') === 'lesson' &&
        slot.allocation_id === allocation.id && slot.stream === stream).length
      if (actual !== expected) {
        warnings.push(allocation.subject_name + ' (' + allocation.teacher_name + '), Stream ' + stream +
          ': vinahitajika vipindi ' + expected + ', lakini vimepangwa ' + actual + '.')
      }
    }
    if (!(allocation.streams || []).length) {
      warnings.push(allocation.subject_name + ': Teacher Allocation haina mikondo iliyoainishwa; hakiki mikondo inayohusika.')
    }
  }

  return { errors: [...new Set(errors)], warnings: [...new Set(warnings)] }
}
