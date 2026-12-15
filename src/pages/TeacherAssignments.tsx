/* eslint-disable react-hooks/set-state-in-effect */
import { useCallback, useEffect, useMemo, useState } from 'react'
import AppLayout from '../components/layout/AppLayout'
import { supabase } from '../lib/supabase'

type Profile = {
  id: string
  full_name: string
  role: string | null
  subject: string | null
  forms: string[] | null
}
type FormRow = { id: string; name: string }
type SubjectRow = { id: string; name: string }
type AssignmentRow = { profile_id: string; form_id: string; subject_id: string; academic_year: string; is_active?: boolean }

const DEFAULT_ACADEMIC_YEAR = '2027'
const supportedRoles = new Set(['mwalimu', 'teacher', 'head academic teacher', 'mkuu wa shule'])

export default function TeacherAssignments() {
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [forms, setForms] = useState<FormRow[]>([])
  const [subjects, setSubjects] = useState<SubjectRow[]>([])
  const [assignments, setAssignments] = useState<AssignmentRow[]>([])
  const [teacherId, setTeacherId] = useState('')
  const [academicYear, setAcademicYear] = useState(DEFAULT_ACADEMIC_YEAR)
  const [selectedForms, setSelectedForms] = useState<string[]>([])
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  const teacher = profiles.find(profile => profile.id === teacherId) || null
  const teacherAssignments = useMemo(
    () => assignments.filter(row => row.profile_id === teacherId && row.academic_year === academicYear && row.is_active !== false),
    [assignments, teacherId, academicYear],
  )

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    const [profileResult, formResult, subjectResult, assignmentResult] = await Promise.all([
      supabase.from('profiles')
        .select('id,full_name,role,subject,forms')
        .eq('is_active', true)
        .order('full_name'),
      supabase.from('forms').select('id,name').order('name'),
      supabase.from('subjects').select('id,name').order('name'),
      supabase.from('teacher_form_subjects')
        .select('profile_id,form_id,subject_id,academic_year,is_active')
        .eq('academic_year', academicYear)
        .eq('is_active', true),
    ])

    if (profileResult.error) {
      setError('Imeshindikana kupakia walimu: ' + profileResult.error.message)
      setProfiles([])
    } else {
      const validProfiles = (profileResult.data || []).filter(profile =>
        supportedRoles.has(String(profile.role || '').trim().toLocaleLowerCase()),
      ) as Profile[]
      setProfiles(validProfiles)
      setTeacherId(current => validProfiles.some(profile => profile.id === current) ? current : (validProfiles[0]?.id || ''))
    }
    if (formResult.error) setError('Imeshindikana kupakia vidato: ' + formResult.error.message)
    else setForms(formResult.data || [])
    if (subjectResult.error) setError('Imeshindikana kupakia masomo: ' + subjectResult.error.message)
    else setSubjects(subjectResult.data || [])
    if (assignmentResult.error) setError('Imeshindikana kupakia assignments: ' + assignmentResult.error.message)
    else setAssignments((assignmentResult.data || []) as AssignmentRow[])
    setLoading(false)
  }, [academicYear])

  useEffect(() => { void load() }, [load])

  useEffect(() => {
    if (!teacher) {
      setSelectedForms([])
      setSelectedSubjects([])
      return
    }
    if (teacherAssignments.length) {
      setSelectedForms([...new Set(teacherAssignments.map(row => row.form_id))])
      setSelectedSubjects([...new Set(teacherAssignments.map(row => row.subject_id))])
      return
    }

    // Compatibility fallback for older profiles that have not yet been normalized.
    const legacyForms = new Set((teacher.forms || []).map(value => value.trim().toLocaleLowerCase()))
    const legacySubjects = new Set((teacher.subject || '').split(',').map(value => value.trim().toLocaleLowerCase()).filter(Boolean))
    setSelectedForms(forms.filter(form => legacyForms.has(form.name.toLocaleLowerCase())).map(form => form.id))
    setSelectedSubjects(subjects.filter(subject => legacySubjects.has(subject.name.toLocaleLowerCase())).map(subject => subject.id))
  }, [teacher, teacherId, forms, subjects, teacherAssignments])

  function toggleSelection(current: string[], id: string, setter: (value: string[]) => void) {
    setter(current.includes(id) ? current.filter(value => value !== id) : [...current, id])
  }

  async function save() {
    if (!teacher) return
    if (!selectedForms.length || !selectedSubjects.length) {
      setError('Chagua angalau kidato kimoja na somo moja.')
      return
    }
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const { data: response, error: requestError } = await supabase.functions.invoke('mwiseco-admin-api', {
        body: {
          action: 'save_teacher_academic_assignments',
          payload: {
            teacher_id: teacher.id,
            academic_year: academicYear,
            form_ids: [...new Set(selectedForms)],
            subject_ids: [...new Set(selectedSubjects)],
          },
        },
      })
      if (requestError || response?.error || !response?.ok) {
        throw new Error(response?.error || requestError?.message || 'Imeshindikana kuhifadhi mgawanyo wa mwalimu.')
      }
      const result = response.data as { assignments_saved?: number; forms_saved?: number; subjects_saved?: number }
      await load()
      setNotice(
        'Mgawanyo wa ' + teacher.full_name + ' umehifadhiwa: vidato ' +
        (result.forms_saved ?? selectedForms.length) + ', masomo ' +
        (result.subjects_saved ?? selectedSubjects.length) + ', miunganiko ' +
        (result.assignments_saved ?? 0) + '.',
      )
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Imeshindikana kuhifadhi mgawanyo wa mwalimu.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <AppLayout>
      <div className="mx-auto max-w-5xl space-y-5">
        <header className="rounded-2xl bg-slate-950 p-5 text-white sm:p-6">
          <p className="text-xs font-semibold uppercase tracking-widest text-blue-200">Academic staff registry</p>
          <h1 className="mt-2 text-2xl font-bold">Walimu, Vidato na Masomo</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-blue-100">
            Mgawanyo huhifadhiwa kama rekodi tofauti za mwalimu, kidato, somo na mwaka. Taarifa za zamani za profiles zinaendelea kusawazishwa kwa mifumo inayozitumia.
          </p>
        </header>

        {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}

        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-semibold text-slate-700">
              Mwaka wa masomo
              <input
                value={academicYear}
                onChange={event => setAcademicYear(event.target.value)}
                inputMode="numeric"
                maxLength={4}
                pattern="[0-9]{4}"
                className="mt-1.5 w-full rounded-xl border border-slate-300 p-3 font-normal"
              />
            </label>
            <label className="block text-sm font-semibold text-slate-700">
              Chagua mwalimu
              <select
                value={teacherId}
                onChange={event => setTeacherId(event.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white p-3 font-normal"
              >
                <option value="">Chagua mwalimu</option>
                {profiles.map(profile => (
                  <option key={profile.id} value={profile.id}>
                    {profile.full_name} · {profile.role}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {teacher && (
            <div className="mt-4 rounded-xl bg-slate-50 p-3 text-sm">
              <p className="font-semibold text-slate-900">{teacher.full_name}</p>
              <p className="text-slate-600">{teacher.role || 'Mwalimu'}</p>
              <p className="mt-1 text-xs text-slate-500">
                Taarifa ya awali ya somo: {teacher.subject || 'Haijawekwa'}
              </p>
            </div>
          )}
        </section>

        {loading ? (
          <div className="rounded-xl border bg-white p-8 text-center text-sm text-slate-500">Inapakia taarifa...</div>
        ) : teacher ? (
          <>
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
              <div className="mb-3">
                <h2 className="font-bold text-slate-900">Vidato anavyofundisha</h2>
                <p className="text-xs text-slate-500">Chagua vidato vyote vinavyohusika.</p>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {forms.map(form => (
                  <label key={form.id} className="flex items-center gap-2 rounded-xl border border-slate-200 p-3 text-sm">
                    <input
                      type="checkbox"
                      checked={selectedForms.includes(form.id)}
                      onChange={() => toggleSelection(selectedForms, form.id, setSelectedForms)}
                    />
                    {form.name}
                  </label>
                ))}
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
              <div className="mb-3">
                <h2 className="font-bold text-slate-900">Masomo anayofundisha</h2>
                <p className="text-xs text-slate-500">Unaweza kuchagua zaidi ya somo moja.</p>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {subjects.map(subject => (
                  <label key={subject.id} className="flex items-center gap-2 rounded-xl border border-slate-200 p-3 text-sm">
                    <input
                      type="checkbox"
                      checked={selectedSubjects.includes(subject.id)}
                      onChange={() => toggleSelection(selectedSubjects, subject.id, setSelectedSubjects)}
                    />
                    {subject.name}
                  </label>
                ))}
              </div>
            </section>

            <button
              type="button"
              onClick={save}
              disabled={saving || loading}
              className="w-full rounded-xl bg-blue-700 px-5 py-3 font-semibold text-white shadow-sm disabled:opacity-50"
            >
              {saving ? 'Inahifadhi mgawanyo...' : 'Hifadhi mgawanyo wa mwalimu'}
            </button>
          </>
        ) : (
          <div className="rounded-xl border bg-white p-8 text-center text-sm text-slate-500">
            Hakuna mwalimu anayepatikana. Hakikisha profiles zina role sahihi.
          </div>
        )}
      </div>
    </AppLayout>
  )
}
