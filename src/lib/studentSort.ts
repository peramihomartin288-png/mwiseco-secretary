export type StudentSortable = { sex?: unknown; student_name?: unknown; candidate_name?: unknown; name?: unknown; student_number?: unknown; exam_number?: unknown }

export const sortGirlsFirst = <T extends StudentSortable>(students: T[]): T[] => {
  const genderRank = (value: unknown) => {
    const sex = String(value ?? '').trim().toLowerCase()
    if (['f', 'female', 'ke', 'girl', 'girls', 'msichana', 'wasichana'].includes(sex)) return 0
    if (['m', 'male', 'me', 'boy', 'boys', 'mvulana', 'wavulana'].includes(sex)) return 1
    return 2
  }
  const nameOf = (student: T) => String(student.student_name ?? student.candidate_name ?? student.name ?? student.student_number ?? student.exam_number ?? '')
  return [...students].sort((a, b) => {
    const genderDifference = genderRank(a.sex) - genderRank(b.sex)
    if (genderDifference) return genderDifference
    return nameOf(a).localeCompare(nameOf(b), 'sw', { sensitivity: 'base', numeric: true })
  })
}
