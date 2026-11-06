export type StudentSortable = {
  sex?: unknown
  gender?: unknown
  jinsia?: unknown
  student_name?: unknown
  candidate_name?: unknown
  full_name?: unknown
  name?: unknown
  student_number?: unknown
  exam_number?: unknown
}

const genderRank = (student: StudentSortable): number => {
  const raw = String(student.sex ?? student.gender ?? student.jinsia ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\\u0300-\\u036f]/g, '')
  // Accept database codes (F/M), English labels and Swahili labels,
  // including values such as "KE (F)" and "ME (M)".
  if (/^(f|female|ke|girl|girls|msichana|wasichana)(\\b|\\s|\\()/i.test(raw)) return 0
  if (/^(m|male|me|boy|boys|mvulana|wavulana)(\\b|\\s|\\()/i.test(raw)) return 1
  return 2
}

const studentName = (student: StudentSortable): string =>
  String(student.student_name ?? student.candidate_name ?? student.full_name ??
    student.name ?? student.student_number ?? student.exam_number ?? '')
    .trim()

/** Wasichana A-Z, kisha wavulana A-Z; records with unknown sex follow last. */
export const sortGirlsFirst = <T extends StudentSortable>(students: T[]): T[] =>
  [...students].sort((a, b) => {
    const byGender = genderRank(a) - genderRank(b)
    if (byGender !== 0) return byGender
    return studentName(a).localeCompare(studentName(b), 'en', {
      sensitivity: 'base',
      numeric: true,
      ignorePunctuation: true,
    })
  })
