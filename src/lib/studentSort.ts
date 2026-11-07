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

const firstNonEmpty = (...values: unknown[]): string => {
  for (const value of values) {
    const text = String(value ?? '').trim()
    if (text) return text
  }
  return ''
}

const genderRank = (student: StudentSortable): number => {
  const raw = firstNonEmpty(student.sex, student.gender, student.jinsia)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  // F / KE / Female / Wasichana (including labels such as "KE (F)")
  if (/^(f|female|ke|girl|girls|msichana|wasichana)(\b|\s|\()/i.test(raw)) return 0
  // M / ME / Male / Wavulana (including labels such as "ME (M)")
  if (/^(m|male|me|boy|boys|mvulana|wavulana)(\b|\s|\()/i.test(raw)) return 1
  return 2
}

const studentName = (student: StudentSortable): string =>
  firstNonEmpty(
    student.student_name,
    student.candidate_name,
    student.full_name,
    student.name,
    student.student_number,
    student.exam_number,
  )

/**
 * Shared ordering for all Secretary student lists and exports:
 * girls (F) A-Z, boys (M) A-Z, then records with unknown gender A-Z.
 * This function never mutates the source array.
 */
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


/** Stable cross-exam identity for a student when legacy registration numbers differ. */
export const studentIdentityKey = (student: StudentSortable): string => {
  const name = firstNonEmpty(
    student.student_name,
    student.candidate_name,
    student.full_name,
    student.name,
  )
  const normalizedName = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase()

  return normalizedName || firstNonEmpty(student.student_number, student.exam_number)
}
