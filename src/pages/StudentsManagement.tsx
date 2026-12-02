import { useEffect, useMemo, useRef, useState } from 'react'
import AppLayout from '../components/layout/AppLayout'
import { supabase } from '../lib/supabase'
import * as XLSX from 'xlsx'

type FormRow = { id: string; name: string }
type SubjectRow = { id: string; name: string }
type StudentRow = { id: string; student_number: string; full_name: string; sex: 'F' | 'M'; form_id: string; academic_year: string; cohort_start_year?: number | null; subject_count: number }
type StudentSchoolResult = { id: string; student_number: string; student_name: string; exam_type: string; form: string; year: string; sex: string | null; points: string | null; division: string | null; subjects: Record<string, unknown> | null; total_average: number | null }
type StudentNectaResult = { id: string; exam_number: string; exam_type: string; year: string; points: string | null; division: string | null; subjects: Record<string, unknown> | null }
type ImportRow = { full_name: string; sex: 'F' | 'M'; subjects: string[] }
type SubjectImportRow = { full_name:string; sex:'F'|'M'; student_id:string; subject_ids:string[] }

const yearNow = String(Math.max(new Date().getFullYear(), 2027))
const norm = (value: unknown) => String(value ?? '').trim()
const key = (value: unknown) => norm(value).toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[._-]/g, ' ').replace(/\s+/g, ' ').trim()

function parseSex(value: unknown): 'F' | 'M' | null {
  const v = key(value)
  if (['f', 'female', 'girl', 'msichana', 'ke'].includes(v)) return 'F'
  if (['m', 'male', 'boy', 'mvulana', 'me'].includes(v)) return 'M'
  return null
}

export default function StudentsManagement() {
  const fileRef = useRef<HTMLInputElement>(null)
  const subjectFileRef = useRef<HTMLInputElement>(null)
  const [forms, setForms] = useState<FormRow[]>([])
  const [subjects, setSubjects] = useState<SubjectRow[]>([])
  const [students, setStudents] = useState<StudentRow[]>([])
  const [formId, setFormId] = useState('')
  const [academicYear, setAcademicYear] = useState(yearNow)
  const [fullName, setFullName] = useState('')
  const [sex, setSex] = useState<'F' | 'M'>('F')
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([])
  const [importRows, setImportRows] = useState<ImportRow[]>([])
  const [subjectImportMode,setSubjectImportMode]=useState<'single'|'matrix'>('single')
  const [subjectImportId,setSubjectImportId]=useState('')
  const [subjectImportRows,setSubjectImportRows]=useState<SubjectImportRow[]>([])
  const [busy, setBusy] = useState(false)
  const [progressionBusy, setProgressionBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [activeService, setActiveService] = useState<'single'|'excel'|'roster'|'subjects'|'progression'|null>(null)
  const [rosterSearch, setRosterSearch] = useState('')
  const [rosterFormFilter, setRosterFormFilter] = useState('all')
  const [rosterYearFilter, setRosterYearFilter] = useState('all')
  const [editingStudent, setEditingStudent] = useState<StudentRow | null>(null)
  const [editFullName, setEditFullName] = useState('')
  const [editSex, setEditSex] = useState<'F'|'M'>('F')
  const [editSubjectIds, setEditSubjectIds] = useState<string[]>([])
  const [editSubjectsLoading, setEditSubjectsLoading] = useState(false)
  const [editBusy, setEditBusy] = useState(false)
  const [archiveBusy, setArchiveBusy] = useState<string | null>(null)
  const [profileStudent, setProfileStudent] = useState<StudentRow | null>(null)
  const [profileLoading, setProfileLoading] = useState(false)
  const [profileError, setProfileError] = useState('')
  const [profileSchoolResults, setProfileSchoolResults] = useState<StudentSchoolResult[]>([])
  const [profileNectaResults, setProfileNectaResults] = useState<StudentNectaResult[]>([])

  async function load() {
    setLoading(true)
    setError('')
    const [f, s] = await Promise.all([
      supabase.from('forms').select('id,name').order('name'),
      supabase.from('subjects').select('id,name').order('name'),
    ])
    if (f.error) setError(f.error.message); else setForms(f.data || [])
    if (s.error) setError(s.error.message); else setSubjects(s.data || [])
    // Read every active student in bounded pages; PostgREST otherwise caps results.
    const studentRows: Array<{id:string;student_number:string;full_name:string;sex:'F'|'M';form_id:string;academic_year:string;cohort_start_year:number|null}> = []
    const pageSize = 500
    for (let offset = 0; ; offset += pageSize) {
      const st = await supabase.from('students')
        .select('id,student_number,full_name,sex,form_id,academic_year,cohort_start_year')
        .eq('is_active', true)
        .order('full_name', { ascending: true })
        .range(offset, offset + pageSize - 1)
      if (st.error) {
        setError(st.error.message)
        setStudents([])
        setLoading(false)
        return
      }
      studentRows.push(...(st.data || []))
      if (!st.data || st.data.length < pageSize) break
    }
    // Keep each student_subjects request small enough for mobile networks and URL limits.
    const counts = new Map<string, number>()
    const ids = studentRows.map(row => row.id)
    for (let offset = 0; offset < ids.length; offset += 80) {
      const chunk = ids.slice(offset, offset + 80)
      const registrations = await supabase.from('student_subjects')
        .select('student_id,academic_year')
        .in('student_id', chunk)
      if (registrations.error) {
        setError(registrations.error.message)
        break
      }
      for (const row of registrations.data || []) {
        const countKey = row.student_id + ':' + row.academic_year
        counts.set(countKey, (counts.get(countKey) || 0) + 1)
      }
    }
    setStudents(studentRows.map(row => ({ ...row, subject_count: counts.get(row.id + ':' + row.academic_year) || 0 })))
    setLoading(false)
  }

  useEffect(() => { void load() }, [academicYear, formId])

  const filteredStudents = useMemo(() => {
    const q = rosterSearch.trim().toLocaleLowerCase()
    return students
      .filter(student => {
        const matchesSearch = !q || student.full_name.toLocaleLowerCase().includes(q) || student.student_number.toLocaleLowerCase().includes(q)
        const matchesForm = rosterFormFilter === 'all' || student.form_id === rosterFormFilter
        const matchesYear = rosterYearFilter === 'all' || student.academic_year === rosterYearFilter
        return matchesSearch && matchesForm && matchesYear
      })
      .sort((a, b) => {
        // Wasichana (F) kwanza, wavulana (M) baadaye; kila kundi A-Z.
        if (a.sex !== b.sex) return a.sex === 'F' ? -1 : 1
        return a.full_name.localeCompare(b.full_name, 'sw', { sensitivity: 'base' })
      })
  }, [students, rosterSearch, rosterFormFilter, rosterYearFilter])

  const profileTimeline = useMemo(() => {
    if (!profileStudent) return []
    const currentFormLabel = forms.find(form => form.id === profileStudent.form_id)?.name || 'Form 1'
    const currentFormNumber = Number((currentFormLabel.match(/\d+/) || ['1'])[0])
    const currentYear = Number(profileStudent.academic_year)
    const startYear = profileStudent.cohort_start_year ?? currentYear - currentFormNumber + 1
    return Array.from({ length: Math.max(1, currentFormNumber) }, (_, index) => {
      const formNumber = index + 1
      const year = startYear + index
      const formName = 'Form ' + formNumber
      return {
        formName,
        year,
        isCurrent: formNumber === currentFormNumber,
        school: profileSchoolResults.filter(result => Number(result.year) === year && result.form === formName),
        necta: profileNectaResults.filter(result =>
          (formNumber === 2 && result.exam_type.toUpperCase() === 'FTNA' && Number(result.year) === year) ||
          (formNumber === 4 && result.exam_type.toUpperCase() === 'CSEE' && Number(result.year) === year)
        ),
      }
    })
  }, [profileStudent, forms, profileSchoolResults, profileNectaResults])

  const subjectMap = useMemo(() => new Map<string, string>(subjects.map(s => [key(s.name), s.id] as [string, string])), [subjects])
  
  function toggleSubject(id: string) {
    setSelectedSubjects(current => current.includes(id) ? current.filter(x => x !== id) : [...current, id])
  }

  function parseWorkbook(file: File) {
    setError(''); setMessage('')
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const workbook = XLSX.read(reader.result, { type: 'array' })
        const sheet = workbook.Sheets[workbook.SheetNames[0]]
        if (!sheet) throw new Error('Excel haina worksheet yenye taarifa.')
        const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' })
        const nameHeaders = ['jina', 'majina', 'majina kamili', 'jina kamili', 'jina la mwanafunzi', 'majina ya mwanafunzi', 'full name', 'fullname', 'student name', 'name']
        const sexHeaders = ['jinsia', 'jinsia ya mwanafunzi', 'sex', 'gender']
        const subjectHeaders = ['masomo', 'subjects', 'subject']
        const findValue = (row: Record<string, unknown>, aliases: string[]) => Object.entries(row).find(([header]) => aliases.includes(key(header)))?.[1]
        const parsed: ImportRow[] = []
        const invalidRows: number[] = []
        raw.forEach((row, index) => {
          const name = norm(findValue(row, nameHeaders)).replace(/\s+/g, ' ')
          const gender = parseSex(findValue(row, sexHeaders))
          const subjectText = norm(findValue(row, subjectHeaders))
          const list = subjectText ? subjectText.split(/[,;|]/).map(key).filter(Boolean) : []
          if (!name && !norm(findValue(row, sexHeaders))) return
          if (!name || !gender) { invalidRows.push(index + 2); return }
          parsed.push({ full_name: name, sex: gender, subjects: list })
        })
        if (invalidRows.length) {
          setImportRows([])
          setError('Safu ya Jina au Jinsia haijakamilika kwenye mistari: ' + invalidRows.slice(0, 12).join(', ') + (invalidRows.length > 12 ? '…' : '') + '. Hakikisha Excel ina vichwa Jina na Jinsia.')
          return
        }
        if (!parsed.length) { setImportRows([]); setError('Hakuna wanafunzi waliotambulika. Excel lazima iwe na safu za Jina na Jinsia.'); return }
        setImportRows(parsed)
      } catch (e) { setImportRows([]); setError(e instanceof Error ? e.message : 'Imeshindikana kusoma Excel. Hakikisha ni .xlsx au .xls.') }
    }
    reader.onerror = () => setError('Imeshindikana kusoma faili la Excel.')
    reader.readAsArrayBuffer(file)
  }


  const optionalSubjectNames=['Literature in English','Elimu ya Dini ya Kiislamu','Fasihi ya Kiswahili','Biology','Physics','Chemistry','Computer Science']
  const optionalSubjects=subjects.filter(s=>optionalSubjectNames.some(n=>key(n)===key(s.name)))
  const ticked=(v:unknown)=>['✓','✔','☑','x','yes','y','1','true','ndio','ndiyo','selected','tick'].includes(norm(v).toLowerCase())

  function parseSubjectWorkbook(file:File){
    setError('');setMessage('');setSubjectImportRows([])
    if(!formId){setError('Chagua kidato kabla ya kupakia Excel B.');return}
    if(subjectImportMode==='single'&&!subjectImportId){setError('Chagua somo kwanza.');return}
    const reader=new FileReader()
    reader.onload=()=>{
      try{
        const wb=XLSX.read(reader.result,{type:'array'}), sheet=wb.Sheets[wb.SheetNames[0]]
        if(!sheet)throw new Error('Excel haina worksheet.')
        const raw=XLSX.utils.sheet_to_json<Record<string,unknown>>(sheet,{defval:''})
        const names=['jina','majina','majina kamili','jina kamili','jina la mwanafunzi','majina ya mwanafunzi','full name','fullname','student name','name']
        const sexes=['jinsia','jinsia ya mwanafunzi','sex','gender']
        const val=(row:Record<string,unknown>,aliases:string[])=>Object.entries(row).find(([h])=>aliases.includes(key(h)))?.[1]
        const columns=Object.keys(raw[0]||{}).filter(h=>optionalSubjects.some(s=>key(s.name)===key(h)))
        if(subjectImportMode==='matrix'&&!columns.length)throw new Error('Excel lazima iwe na safu za masomo kati ya masomo saba ya kuchagua.')
        const rows:{full_name:string;sex:'F'|'M';subject_ids:string[]}[]=[]
        const invalid:number[]=[]
        raw.forEach((row,i)=>{
          const full_name=norm(val(row,names)).replace(/\s+/g,' '), sex=parseSex(val(row,sexes))
          if(!full_name&&!norm(val(row,sexes)))return
          if(!full_name||!sex){invalid.push(i+2);return}
          const ids=subjectImportMode==='single'?[subjectImportId]:optionalSubjects.filter(s=>ticked(Object.entries(row).find(([h])=>key(h)===key(s.name))?.[1])).map(s=>s.id)
          rows.push({full_name,sex,subject_ids:[...new Set(ids)]})
        })
        if(invalid.length)throw new Error('Jina au jinsia haijakamilika kwenye mistari: '+invalid.slice(0,10).join(', '))
        if(!rows.length)throw new Error('Hakuna wanafunzi waliopatikana.')
        const matched:SubjectImportRow[]=[],missing:string[]=[],ambiguous:string[]=[]
        rows.forEach(row=>{
          const found=students.filter(s=>key(s.full_name)===key(row.full_name)&&s.sex===row.sex&&s.form_id===formId&&s.academic_year===academicYear)
          if(!found.length)missing.push(row.full_name)
          else if(found.length>1)ambiguous.push(row.full_name)
          else if(row.subject_ids.length)matched.push({...row,student_id:found[0].id})
        })
        if(missing.length)throw new Error('Hawajapatikana kwenye Excel A: '+missing.slice(0,8).join(', '))
        if(ambiguous.length)throw new Error('Majina yanajirudia, hivyo hayawezi kulinganishwa kwa uhakika: '+ambiguous.slice(0,8).join(', '))
        if(!matched.length)throw new Error('Hakuna masomo yaliyowekwa. Weka tiki angalau somo moja.')
        setSubjectImportRows(matched)
      }catch(e){setSubjectImportRows([]);setError(e instanceof Error?e.message:'Imeshindikana kusoma Excel B.')}
    }
    reader.onerror=()=>setError('Imeshindikana kusoma faili.')
    reader.readAsArrayBuffer(file)
  }

  async function importSubjectRows(){
    setBusy(true);setError('');setMessage('')
    try{
      if(!subjectImportRows.length)throw new Error('Pakia Excel B kwanza.')
      const batch=await supabase.from('student_import_batches').insert({file_name:subjectImportMode==='single'?'Excel B - Somo moja':'Excel B - Jedwali la masomo',academic_year:academicYear,total_rows:subjectImportRows.length,status:'processing'}).select('id').single()
      if(batch.error)throw batch.error
      const links=subjectImportRows.flatMap(r=>r.subject_ids.map(subject_id=>({student_id:r.student_id,subject_id,academic_year:academicYear,approval_status:'pending',import_batch_id:batch.data.id})))
      if(!links.length)throw new Error('Hakuna miunganisho ya somo ya kuhifadhi.')
      const saved=await supabase.from('student_subjects').upsert(links,{onConflict:'student_id,subject_id,academic_year',ignoreDuplicates:true})
      if(saved.error)throw saved.error
      const count=await supabase.from('student_subjects').select('id',{count:'exact',head:true}).eq('import_batch_id',batch.data.id)
      if(count.error)throw count.error
      const imported=count.count||0
      const update=await supabase.from('student_import_batches').update({imported_rows:imported,skipped_rows:links.length-imported,status:'completed'}).eq('id',batch.data.id)
      if(update.error)throw update.error
      setSubjectImportRows([]);if(subjectFileRef.current)subjectFileRef.current.value=''
      setMessage(`Excel B imehifadhiwa: miunganisho mipya ${imported} iko Pending Approval; ${links.length-imported} ilikuwa tayari ipo na imerukwa.`)
    }catch(e){setError(e instanceof Error?e.message:'Imeshindikana kuhifadhi masomo.')}
    finally{setBusy(false)}
  }

  async function saveRows(rows: ImportRow[]) {
    if (!formId) throw new Error('Chagua kidato kwanza.')
    if (!rows.length) throw new Error('Hakuna wanafunzi wa kuhifadhi.')
    const unknownSubjects = [...new Set(rows.flatMap(row => row.subjects).map(key).filter(subject => !subjectMap.has(subject)))]
    if (unknownSubjects.length) throw new Error('Masomo haya hayapo kwenye jedwali la Subjects: ' + unknownSubjects.join(', '))
    const sorted = [...rows].sort((a, b) => (a.sex === b.sex ? a.full_name.localeCompare(b.full_name, 'en', { sensitivity: 'base' }) : a.sex === 'F' ? -1 : 1))
    const batchResult = await supabase.from('student_import_batches').insert({
      file_name: 'Secretary student entry',
      academic_year: academicYear,
      total_rows: sorted.length,
      status: 'processing',
    }).select('id').single()
    if (batchResult.error) throw batchResult.error
    const batchId = batchResult.data.id
    let inserted = 0
    try {
      for (const row of sorted) {
        const existing = await supabase.from('students').select('id').eq('form_id', formId).eq('academic_year', academicYear).ilike('full_name', row.full_name).limit(1)
        if (existing.error) throw existing.error
        if (existing.data?.length) continue
        const student = await supabase.from('students').insert({
          full_name: row.full_name,
          sex: row.sex,
          form_id: formId,
          academic_year: academicYear,
          import_batch_id: batchId,
        }).select('id').single()
        if (student.error) throw student.error
        const ids = (row.subjects || []).map(s => subjectMap.get(s)).filter((id): id is string => Boolean(id))
        if (ids.length) {
          const linked = await supabase.from('student_subjects').insert(ids.map(subject_id => ({
            student_id: student.data.id, subject_id, academic_year: academicYear,
          })))
          if (linked.error) throw linked.error
        }
        inserted++
      }
      const updated = await supabase.from('student_import_batches').update({
        imported_rows: inserted, skipped_rows: sorted.length - inserted, status: 'completed',
      }).eq('id', batchId)
      if (updated.error) throw updated.error
    } catch (e) {
      await supabase.from('student_import_batches').update({ imported_rows: inserted, skipped_rows: sorted.length - inserted, status: 'failed' }).eq('id', batchId)
      throw e
    }
    await load()
    setImportRows([])
    setFullName('')
    setSelectedSubjects([])
    if (fileRef.current) fileRef.current.value = ''
    setMessage(`Wanafunzi ${inserted} wamehifadhiwa. Namba za usajili zimetengenezwa moja kwa moja na mfumo kwa kidato na mwaka wa masomo.`)
  }

  async function advanceAcademicYear() {
    const fromYear = Number(academicYear)
    if (!Number.isInteger(fromYear) || fromYear < 2000 || fromYear > 9998) {
      setError('Weka mwaka sahihi wa masomo kwanza.')
      return
    }
    const toYear = fromYear + 1
    const confirmed = window.confirm('Una uhakika unataka kuendeleza wanafunzi wote hai wa mwaka ' + fromYear + ' kwenda ' + toYear + '? Form 1→2, Form 2→3, Form 3→4; Form 4 watahitimu na kuwa inactive. Masomo ya mwaka uliopita na historia vitahifadhiwa.')
    if (!confirmed) return
    setProgressionBusy(true); setError(''); setMessage('')
    try {
      const result = await supabase.rpc('advance_students_academic_year', { p_from_year: fromYear, p_to_year: toYear })
      if (result.error) throw result.error
      const data = result.data as { promoted_students?: number; graduated_students?: number; copied_subject_registrations?: number }
      setAcademicYear(String(toYear))
      setMessage('Mwaka ' + fromYear + ' umeendelezwa kwenda ' + toYear + '. Wanafunzi waliohamia kidato kinachofuata: ' + (data.promoted_students ?? 0) + '; waliohitimu Form Four: ' + (data.graduated_students ?? 0) + '; usajili wa masomo ulionakiliwa kwa mwaka mpya: ' + (data.copied_subject_registrations ?? 0) + '. Historia ya mwaka uliopita imehifadhiwa.')
    } catch (e) { setError(e instanceof Error ? e.message : 'Imeshindikana kuendeleza wanafunzi.') }
    finally { setProgressionBusy(false) }
  }

  async function openStudentProfile(student: StudentRow) {
    setProfileStudent(student)
    setProfileLoading(true)
    setProfileError('')
    setProfileSchoolResults([])
    setProfileNectaResults([])
    setEditingStudent(null)
    try {
      const currentFormLabel = forms.find(form => form.id === student.form_id)?.name || 'Form 1'
      const currentFormNumber = Number((currentFormLabel.match(/\d+/) || ['1'])[0])
      const currentYear = Number(student.academic_year)
      const startYear = student.cohort_start_year ?? currentYear - currentFormNumber + 1
      const school = await supabase.from('results_school')
        .select('id,student_number,student_name,exam_type,form,year,sex,points,division,subjects,total_average')
        .eq('student_number', student.student_number)
        .gte('year', String(startYear))
        .lte('year', String(currentYear))
        .order('year', { ascending: true })
      if (school.error) throw school.error
      const validSchoolResults = (school.data || []).filter(result => {
        const resultYear = Number(result.year)
        const resultFormNumber = resultYear - startYear + 1
        return resultFormNumber >= 1 && resultFormNumber <= currentFormNumber && result.form === 'Form ' + resultFormNumber
      }) as StudentSchoolResult[]
      setProfileSchoolResults(validSchoolResults)

      const expectedNectaYears = [startYear + 1, startYear + 3].filter(year => year <= currentYear).map(String)
      if (expectedNectaYears.length) {
        const necta = await supabase.from('results_necta')
          .select('id,exam_number,exam_type,year,points,division,subjects')
          .eq('exam_number', student.student_number)
          .in('year', expectedNectaYears)
        if (necta.error) throw necta.error
        const validNectaResults = (necta.data || []).filter(result => {
          const type = String(result.exam_type || '').toUpperCase()
          return (type === 'FTNA' && Number(result.year) === startYear + 1) ||
            (type === 'CSEE' && Number(result.year) === startYear + 3)
        }) as StudentNectaResult[]
        setProfileNectaResults(validNectaResults)
      }
    } catch (e) {
      setProfileError(e instanceof Error ? e.message : 'Imeshindikana kupakia historia ya matokeo.')
    } finally {
      setProfileLoading(false)
    }
  }

  async function openStudentEditor(student: StudentRow) {
    setEditingStudent(student)
    setEditFullName(student.full_name)
    setEditSex(student.sex)
    setEditSubjectIds([])
    setEditSubjectsLoading(true)
    setError('')
    const result = await supabase.from('student_subjects').select('subject_id')
      .eq('student_id', student.id).eq('academic_year', student.academic_year)
    if (result.error) setError('Imeshindikana kupakia masomo ya mwanafunzi: ' + result.error.message)
    else setEditSubjectIds([...new Set((result.data || []).map(row => row.subject_id))])
    setEditSubjectsLoading(false)
  }

  const newCurriculumRequiredNames = ['Mathematics', 'Kiswahili', 'English', 'Business Study', 'Geography', 'Historia ya Tanzania na Maadili']

  async function saveStudentEdits(event: React.FormEvent) {
    event.preventDefault()
    if (!editingStudent) return
    const cleanedName = editFullName.trim().replace(/\s+/g, ' ')
    if (cleanedName.length < 2) {
      setError('Andika jina kamili la mwanafunzi.')
      return
    }
    setEditBusy(true); setError(''); setMessage('')
    try {
      const isNewCurriculum = editingStudent.cohort_start_year != null && editingStudent.cohort_start_year >= 2025
      const requiredIds = isNewCurriculum ? subjects.filter(subject => newCurriculumRequiredNames.includes(subject.name)).map(subject => subject.id) : []
      if (isNewCurriculum && requiredIds.length !== 6) throw new Error('Masomo sita ya lazima hayajapatikana yote kwenye jedwali la Subjects. Hakuna mabadiliko yaliyohifadhiwa.')
      const finalSubjectIds = [...new Set([...editSubjectIds, ...requiredIds])]
      const toAdd = finalSubjectIds.filter(id => !editSubjectIds.includes(id))
      const toRemove = editSubjectIds.filter(id => !finalSubjectIds.includes(id))
      if (toAdd.length) {
        const added = await supabase.from('student_subjects').upsert(
          toAdd.map(subject_id => ({ student_id: editingStudent.id, subject_id, academic_year: editingStudent.academic_year, approval_status: 'pending' })),
          { onConflict: 'student_id,subject_id,academic_year', ignoreDuplicates: true }
        )
        if (added.error) throw added.error
      }
      if (toRemove.length) {
        const removed = await supabase.from('student_subjects').delete().eq('student_id', editingStudent.id)
          .eq('academic_year', editingStudent.academic_year).in('subject_id', toRemove)
        if (removed.error) throw removed.error
      }
      const result = await supabase.from('students').update({ full_name: cleanedName, sex: editSex })
        .eq('id', editingStudent.id).select('id').maybeSingle()
      if (result.error) throw result.error
      if (!result.data) throw new Error('Taarifa hazikubadilika. Hakikisha una ruhusa ya kuhariri mwanafunzi.')
      setEditingStudent(null)
      await load()
      setMessage('Taarifa na masomo ya ' + cleanedName + ' zimehifadhiwa kikamilifu.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Imeshindikana kuhariri taarifa za mwanafunzi.')
    } finally { setEditBusy(false) }
  }

  async function archiveStudent(student: StudentRow) {
    const confirmed = window.confirm('Unataka kumwondoa ' + student.full_name + ' kwenye orodha ya wanafunzi hai? Historia ya matokeo na taarifa zake za zamani zitahifadhiwa; mwanafunzi hatafutwa kabisa kwenye database.')
    if (!confirmed) return
    setArchiveBusy(student.id); setError(''); setMessage('')
    try {
      const result = await supabase.from('students')
        .update({ is_active: false })
        .eq('id', student.id)
        .select('id')
        .maybeSingle()
      if (result.error) throw result.error
      if (!result.data) throw new Error('Mwanafunzi hakuondolewa. Huenda huna ruhusa ya kufanya mabadiliko.')
      await load()
      setMessage(student.full_name + ' ameondolewa kwenye orodha hai. Historia yake imehifadhiwa.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Imeshindikana kumwondoa mwanafunzi.')
    } finally { setArchiveBusy(null) }
  }

  async function addOne(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('')
    try {
      const names = fullName.trim().replace(/\s+/g, ' ').split(' ').filter(Boolean)
      if (names.length !== 3) throw new Error('Andika majina matatu kamili ya mwanafunzi (mfano: Asha Juma Mushi).')
      await saveRows([{ full_name: names.join(' '), sex, subjects: selectedSubjects.map(id => subjects.find(s => s.id === id)?.name || '').filter(Boolean) }])
    } catch (e) { setError(e instanceof Error ? e.message : 'Imeshindikana kuhifadhi mwanafunzi.') }
    finally { setBusy(false) }
  }

  async function importExcel() {
    setBusy(true); setError(''); setMessage('')
    try { await saveRows(importRows) }
    catch (e) { setError(e instanceof Error ? e.message : 'Excel import imeshindikana.') }
    finally { setBusy(false) }
  }

  return <AppLayout>
    <div className="mx-auto max-w-6xl space-y-5 px-1 sm:px-0">
      <header className="overflow-hidden rounded-2xl bg-gradient-to-r from-slate-950 via-blue-950 to-indigo-900 p-5 text-white shadow-sm sm:p-7">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-200">Secretary · Student registry</p>
        <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Usimamizi wa Wanafunzi</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-blue-100">Chagua huduma unayotaka kufanya. Kila huduma itafunguka kivyake ili kurahisisha kazi.</p>
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-white/10 p-3"><p className="text-xs text-blue-100">Wanafunzi kwenye orodha</p><p className="mt-1 text-2xl font-bold">{students.length}</p></div>
          <div className="rounded-xl bg-white/10 p-3"><p className="text-xs text-blue-100">Masomo ya lazima</p><p className="mt-1 text-2xl font-bold">Kiotomatiki</p></div>
          <div className="col-span-2 rounded-xl bg-white/10 p-3 sm:col-span-1"><p className="text-xs text-blue-100">Mwaka unaosimamiwa</p><p className="mt-1 text-2xl font-bold">{academicYear}</p></div>
        </div>
      </header>

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"><b>Kuna tatizo:</b> {error}</div>}
      {message && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{message}</div>}

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="mb-3"><h2 className="font-bold text-slate-900">Chagua kidato na mwaka</h2><p className="text-xs text-slate-500">Mipangilio hii itatumika kwenye huduma utakayochagua.</p></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-semibold text-slate-700">Kidato
            <select className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white p-3 font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" value={formId} onChange={e=>setFormId(e.target.value)}>
              <option value="">Chagua kidato</option>{forms.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
          </label>
          <label className="text-sm font-semibold text-slate-700">Mwaka wa masomo
            <input className="mt-1.5 w-full rounded-xl border border-slate-300 p-3 font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" value={academicYear} onChange={e=>setAcademicYear(e.target.value)} inputMode="numeric" maxLength={4}/>
          </label>
        </div>
      </section>

      <section>
        <div className="mb-3"><h2 className="text-lg font-bold text-slate-900">Huduma za usimamizi</h2><p className="text-sm text-slate-500">Bonyeza card moja kufungua huduma husika.</p></div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <button type="button" onClick={()=>setActiveService('single')} className={`rounded-2xl border p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${activeService==='single'?'border-blue-500 bg-blue-50 ring-2 ring-blue-100':'border-slate-200 bg-white'}`}>
            <span className="text-2xl">👤</span><h3 className="mt-2 font-bold text-slate-900">Sajili mwanafunzi mmoja</h3><p className="mt-1 text-sm text-slate-500">Ingiza majina na jinsia ya mwanafunzi mmoja.</p><span className="mt-3 inline-block text-sm font-semibold text-blue-700">Fungua huduma →</span>
          </button>
          <button type="button" onClick={()=>setActiveService('excel')} className={`rounded-2xl border p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${activeService==='excel'?'border-emerald-500 bg-emerald-50 ring-2 ring-emerald-100':'border-slate-200 bg-white'}`}>
            <span className="text-2xl">📄</span><h3 className="mt-2 font-bold text-slate-900">Sajili wanafunzi wengi</h3><p className="mt-1 text-sm text-slate-500">Ingiza orodha ya wanafunzi kwa kutumia Excel.</p><span className="mt-3 inline-block text-sm font-semibold text-emerald-700">Fungua huduma →</span>
          </button>
          <button type="button" onClick={()=>setActiveService('roster')} className={`rounded-2xl border p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${activeService==='roster'?'border-indigo-500 bg-indigo-50 ring-2 ring-indigo-100':'border-slate-200 bg-white'}`}>
            <span className="text-2xl">📋</span><h3 className="mt-2 font-bold text-slate-900">Orodha ya wanafunzi</h3><p className="mt-1 text-sm text-slate-500">Angalia majina, namba, jinsia na idadi ya masomo.</p><span className="mt-3 inline-block text-sm font-semibold text-indigo-700">Fungua huduma →</span>
          </button>
          <button type="button" onClick={()=>setActiveService('subjects')} className={`rounded-2xl border p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${activeService==='subjects'?'border-violet-500 bg-violet-50 ring-2 ring-violet-100':'border-slate-200 bg-white'}`}>
            <span className="text-2xl">📚</span><h3 className="mt-2 font-bold text-slate-900">Ongeza masomo ya ziada</h3><p className="mt-1 text-sm text-slate-500">Ongeza masomo ya kuchagua kwa wanafunzi waliopo kupitia Excel B.</p><span className="mt-3 inline-block text-sm font-semibold text-violet-700">Fungua huduma →</span>
          </button>
          <button type="button" onClick={()=>setActiveService('progression')} className={`rounded-2xl border p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${activeService==='progression'?'border-amber-500 bg-amber-50 ring-2 ring-amber-100':'border-amber-200 bg-white'}`}>
            <span className="text-2xl">🎓</span><h3 className="mt-2 font-bold text-slate-900">Endeleza kidato kwa mwaka</h3><p className="mt-1 text-sm text-slate-500">Hamisha wanafunzi kwenda kidato kinachofuata.</p><span className="mt-3 inline-block text-sm font-semibold text-amber-700">Fungua huduma →</span>
          </button>
        </div>
      </section>

      {activeService && <div className="flex items-center justify-between rounded-xl border border-blue-100 bg-blue-50 px-4 py-3"><div><p className="text-xs font-semibold uppercase tracking-wide text-blue-700">Huduma iliyochaguliwa</p><p className="font-bold text-slate-900">{({single:'Sajili mwanafunzi mmoja',excel:'Sajili wanafunzi wengi kwa Excel',roster:'Orodha ya wanafunzi',subjects:'Ongeza masomo ya ziada',progression:'Uendelezaji wa kidato'})[activeService]}</p></div><button type="button" onClick={()=>setActiveService(null)} className="rounded-lg border border-blue-200 bg-white px-3 py-2 text-sm font-semibold text-blue-700">Funga huduma ✕</button></div>}
      {!activeService && <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center"><p className="text-3xl">☝️</p><p className="mt-2 font-semibold text-slate-800">Chagua huduma unayotaka kuanza nayo</p><p className="mt-1 text-sm text-slate-500">Sehemu za kazi zitaonekana baada ya kuchagua card hapo juu.</p></div>}

      {activeService==='single' && <section className="rounded-2xl border border-blue-100 bg-white p-4 shadow-sm sm:p-5">
        <h2 className="mb-4 font-bold text-slate-900">Sajili mwanafunzi mmoja</h2>
          <form onSubmit={addOne} className="rounded-xl border border-blue-100 bg-blue-50/40 p-4">
            <div className="mb-3 flex items-center gap-2"><span className="text-xl">👤</span><h3 className="font-bold text-slate-900">Ongeza mwanafunzi mmoja</h3></div>
            <label className="block text-sm font-medium text-slate-700">Majina matatu kamili
              <input required value={fullName} onChange={e=>setFullName(e.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white p-3" placeholder="Mfano: Asha Juma Mushi"/>
            </label>
            <label className="mt-3 block text-sm font-medium text-slate-700">Jinsia
              <select value={sex} onChange={e=>setSex(e.target.value as 'F'|'M')} className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white p-3"><option value="F">Msichana</option><option value="M">Mvulana</option></select>
            </label>
            <details className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
              <summary className="cursor-pointer text-sm font-semibold text-slate-700">Masomo ya ziada (hiari)</summary>
              <p className="my-2 text-xs text-slate-500">Masomo ya lazima ya mtaala mpya huongezwa na mfumo moja kwa moja. Tumia hapa tu kwa masomo mengine ya mwanafunzi.</p>
              <div className="grid grid-cols-2 gap-2">{optionalSubjects.map(s=><label key={s.id} className="flex items-start gap-2 text-sm"><input type="checkbox" checked={selectedSubjects.includes(s.id)} onChange={()=>toggleSubject(s.id)} className="mt-0.5"/><span>{s.name}</span></label>)}</div>
            </details>
            <button disabled={busy || !formId} className="mt-4 w-full rounded-xl bg-blue-700 px-5 py-3 font-semibold text-white shadow-sm disabled:opacity-50">{busy?'Inahifadhi…':'Hifadhi mwanafunzi'}</button>
            {!formId && <p className="mt-2 text-xs text-amber-700">Chagua kidato kwanza ili kuendelea.</p>}
          </form>
      </section>}

      {activeService==='excel' && <section className="rounded-2xl border border-emerald-100 bg-white p-4 shadow-sm sm:p-5">
        <h2 className="mb-4 font-bold text-slate-900">Sajili wanafunzi wengi kwa Excel</h2>
          <div className="rounded-xl border border-emerald-100 bg-emerald-50/40 p-4">
            <div className="mb-3 flex items-center gap-2"><span className="text-xl">📄</span><h3 className="font-bold text-slate-900">Ingiza wanafunzi wengi kwa Excel</h3></div>
            <p className="text-sm leading-6 text-slate-600">Tumia njia hii ikiwa una orodha ya wanafunzi. Faili linahitaji safu mbili tu: <b>Jina</b> na <b>Jinsia</b>. Mfumo utapuuza safu nyingine.</p>
            <div className="mt-3 rounded-lg bg-white p-3 text-xs text-slate-600"><b>Muundo wa Excel:</b><p className="mt-1">Jina | Jinsia</p><p>Asha Juma Mushi | F</p><p>John Peter Mrema | M</p></div>
            <input ref={fileRef} type="file" accept=".xlsx,.xls" onChange={e=>e.target.files?.[0]&&parseWorkbook(e.target.files[0])} className="mt-4 block w-full rounded-lg border border-slate-200 bg-white p-2 text-sm"/>
            {importRows.length>0 && <div className="mt-3 space-y-3"><p className="text-sm font-semibold text-emerald-800">{importRows.length} wamehakikiwa na wako tayari kuingizwa.</p><div className="max-h-52 overflow-auto rounded-lg border bg-white"><table className="w-full text-sm"><thead className="bg-slate-100"><tr><th className="p-2 text-left">Jina</th><th className="p-2">Jinsia</th></tr></thead><tbody>{importRows.slice(0,100).map((r,i)=><tr key={i} className="border-t"><td className="p-2">{r.full_name}</td><td className="p-2 text-center">{r.sex}</td></tr>)}</tbody></table></div><button disabled={busy||!formId} onClick={importExcel} className="w-full rounded-xl bg-emerald-700 px-5 py-3 font-semibold text-white disabled:opacity-50">{busy?'Inaingiza…':'Thibitisha na hifadhi orodha'}</button></div>}
            {!formId && <p className="mt-2 text-xs text-amber-700">Chagua kidato kwanza kabla ya kuingiza Excel.</p>}
          </div>
      </section>}

      {activeService==='roster' && <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="bg-gradient-to-r from-indigo-950 via-blue-900 to-slate-900 p-5 text-white sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-indigo-200">Student directory</p><h2 className="mt-1 text-xl font-bold">Orodha ya wanafunzi</h2><p className="mt-1 text-sm text-blue-100">Tafuta, kagua na simamia taarifa za wanafunzi wote hai.</p></div>
            <div className="rounded-xl bg-white/10 px-4 py-3 text-right"><p className="text-xs text-blue-100">Wanafunzi hai</p><p className="text-2xl font-bold">{students.length}</p></div>
          </div>
        </div>
        <div className="space-y-4 p-4 sm:p-5">
          <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_190px_150px]">
            <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">Tafuta mwanafunzi
              <div className="relative mt-1.5"><span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">⌕</span><input value={rosterSearch} onChange={e=>setRosterSearch(e.target.value)} placeholder="Andika jina au namba ya mwanafunzi..." className="w-full rounded-xl border border-slate-300 bg-slate-50 py-3 pl-9 pr-3 text-sm font-normal normal-case tracking-normal outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-100"/></div>
            </label>
            <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">Chuja kidato
              <select value={rosterFormFilter} onChange={e=>setRosterFormFilter(e.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white p-3 text-sm font-normal normal-case tracking-normal"><option value="all">Vidato vyote</option>{forms.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select>
            </label>
            <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">Chuja mwaka
              <select value={rosterYearFilter} onChange={e=>setRosterYearFilter(e.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white p-3 text-sm font-normal normal-case tracking-normal"><option value="all">Miaka yote</option>{Array.from(new Set(students.map(s=>s.academic_year))).sort((a,b)=>b.localeCompare(a)).map(y=><option key={y} value={y}>{y}</option>)}</select>
            </label>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2.5"><p className="text-sm text-slate-600">Matokeo ya utafutaji: <b className="text-slate-900">{filteredStudents.length}</b> mwanafunzi/wanafunzi</p><button type="button" onClick={()=>{setRosterSearch('');setRosterFormFilter('all');setRosterYearFilter('all')}} className="text-sm font-semibold text-indigo-700 hover:text-indigo-900">Futa vichujio</button></div>
          {loading ? <div className="py-12 text-center text-sm text-slate-500">Inapakia orodha ya wanafunzi…</div> : filteredStudents.length===0 ? <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-12 text-center"><span className="text-3xl">🔎</span><p className="mt-2 font-semibold text-slate-800">Hakuna mwanafunzi aliyepatikana</p><p className="mt-1 text-sm text-slate-500">Jaribu jina tofauti au ondoa vichujio ulivyoweka.</p></div> : <div className="overflow-x-auto rounded-xl border border-slate-200"><table className="w-full min-w-[760px] text-sm"><thead className="bg-slate-100 text-xs uppercase tracking-wide text-slate-500"><tr><th className="p-3 text-left">Namba</th><th className="p-3 text-left">Jina kamili</th><th className="p-3 text-center">Jinsia</th><th className="p-3 text-left">Kidato</th><th className="p-3 text-center">Mwaka</th><th className="p-3 text-center">Masomo</th><th className="p-3 text-center">Vitendo</th></tr></thead><tbody>{filteredStudents.map(s=><tr key={s.id} className="border-t border-slate-100 transition hover:bg-indigo-50/40"><td className="whitespace-nowrap p-3 font-mono text-xs text-slate-500">{s.student_number}</td><td className="min-w-48 p-3"><button type="button" onClick={()=>void openStudentProfile(s)} className="text-left font-semibold text-indigo-800 underline-offset-2 hover:text-indigo-950 hover:underline">{s.full_name}</button><p className="mt-0.5 text-[11px] text-slate-400">Bonyeza kuona historia ya matokeo</p></td><td className="p-3 text-center"><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">{s.sex==='F'?'Msichana':'Mvulana'}</span></td><td className="p-3 text-slate-600">{forms.find(f=>f.id===s.form_id)?.name || '—'}</td><td className="p-3 text-center tabular-nums text-slate-600">{s.academic_year}</td><td className="p-3 text-center"><span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-700">{s.subject_count}</span></td><td className="p-3"><div className="flex justify-center gap-2"><button type="button" onClick={()=>void openStudentEditor(s)} className="rounded-lg border border-indigo-200 bg-white px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50">Hariri</button><button type="button" disabled={archiveBusy===s.id} onClick={()=>void archiveStudent(s)} className="rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50">{archiveBusy===s.id?'Inaondoa…':'Ondoa'}</button></div></td></tr>)}</tbody></table></div>}
          <p className="text-xs leading-5 text-slate-500">Kumbuka: kitendo cha <b>Ondoa</b> humfanya mwanafunzi asiwe kwenye orodha hai; hakifuti historia ya matokeo, masomo au kumbukumbu za miaka iliyopita.</p>
        </div>
      </section>}

      {profileStudent && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-2 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="student-history-title">
        <section className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
          <header className="flex items-start justify-between gap-3 bg-gradient-to-r from-slate-950 via-blue-950 to-indigo-900 p-5 text-white sm:p-6">
            <div className="min-w-0"><p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-blue-200">Student academic profile</p><h2 id="student-history-title" className="mt-1 text-xl font-bold sm:text-2xl">{profileStudent.full_name}</h2><p className="mt-1 text-sm text-blue-100">{profileStudent.student_number} · {forms.find(form => form.id === profileStudent.form_id)?.name || 'Kidato kisichojulikana'} · {profileStudent.academic_year}</p><p className="mt-1 text-xs text-blue-200">Historia ya matokeo kuanzia Form One hadi kidato cha sasa</p></div>
            <button type="button" onClick={()=>setProfileStudent(null)} className="shrink-0 rounded-lg border border-white/25 bg-white/10 px-3 py-2 text-sm font-semibold text-white hover:bg-white/20">Funga ✕</button>
          </header>
          <div className="overflow-y-auto p-4 sm:p-5">
            {profileLoading ? <div className="py-12 text-center text-sm text-slate-500">Inapakia historia ya matokeo…</div> : profileError ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{profileError}</div> : <div className="space-y-4">
              <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-3 text-sm leading-6 text-blue-900">Matokeo yanayoonekana hapa ni yale yaliyohifadhiwa kwenye mfumo. Kidato au mwaka usio na rekodi utaonyesha kuwa matokeo hayajapatikana; hakuna matokeo yanayotengenezwa au kubadilishwa.</div>
              {profileTimeline.map(step=><article key={step.formName} className="overflow-hidden rounded-xl border border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-4 py-3">
                  <div><h3 className="font-bold text-slate-900">{step.formName}</h3><p className="text-xs text-slate-500">Mwaka wa masomo: {step.year}</p></div>
                  {step.isCurrent && <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">Kidato cha sasa</span>}
                </div>
                <div className="space-y-3 p-3 sm:p-4">
                  {step.school.length === 0 && step.necta.length === 0 ? <p className="rounded-lg border border-dashed border-slate-200 px-3 py-4 text-center text-sm text-slate-500">Hakuna matokeo yaliyohifadhiwa kwa {step.formName} mwaka {step.year}.</p> : <>
                    {step.school.map(result=><section key={result.id} className="rounded-xl border border-indigo-100 bg-white p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">Matokeo ya shule · {result.exam_type}</p><p className="text-xs text-slate-500">{result.form} · {result.year}</p></div><div className="flex gap-2 text-xs"><span className="rounded-lg bg-slate-100 px-2.5 py-1 font-semibold text-slate-700">Pointi: {result.points || '—'}</span><span className="rounded-lg bg-indigo-50 px-2.5 py-1 font-bold text-indigo-800">Division {result.division || '—'}</span></div></div>
                      {result.total_average != null && <p className="mt-2 text-xs text-slate-600">Wastani: <b>{Number(result.total_average).toFixed(2)}</b></p>}
                      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">{Object.entries(result.subjects || {}).map(([subject,grade])=><div key={subject} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-2 text-xs"><span className="min-w-0 break-words text-slate-600">{subject}</span><b className="shrink-0 text-slate-900">{String(grade ?? '—')}</b></div>)}</div>
                    </section>)}
                    {step.necta.map(result=><section key={result.id} className="rounded-xl border border-emerald-100 bg-emerald-50/30 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">Matokeo ya NECTA · {result.exam_type}</p><p className="text-xs text-slate-500">Mtihani wa {result.year}</p></div><div className="flex gap-2 text-xs"><span className="rounded-lg bg-white px-2.5 py-1 font-semibold text-slate-700">Pointi: {result.points || '—'}</span><span className="rounded-lg bg-emerald-100 px-2.5 py-1 font-bold text-emerald-800">Division {result.division || '—'}</span></div></div>
                      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">{Object.entries(result.subjects || {}).map(([subject,grade])=><div key={subject} className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-2 text-xs"><span className="min-w-0 break-words text-slate-600">{subject}</span><b className="shrink-0 text-slate-900">{String(grade ?? '—')}</b></div>)}</div>
                    </section>)}
                  </>}
                </div>
              </article>)}
            </div>}
          </div>
        </section>
      </div>}

      {editingStudent && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="edit-student-title">
        <form onSubmit={saveStudentEdits} className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl">
          <div className="bg-gradient-to-r from-indigo-950 to-blue-900 p-5 text-white"><p className="text-xs font-semibold uppercase tracking-wider text-blue-200">Student profile</p><h2 id="edit-student-title" className="mt-1 text-xl font-bold">Hariri taarifa za mwanafunzi</h2><p className="mt-1 text-sm text-blue-100">{editingStudent.student_number}</p></div>
          <div className="space-y-4 p-5">
            <label className="block text-sm font-semibold text-slate-700">Majina kamili<input required minLength={2} maxLength={180} value={editFullName} onChange={e=>setEditFullName(e.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-300 p-3 font-normal outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"/></label>
            <label className="block text-sm font-semibold text-slate-700">Jinsia<select value={editSex} onChange={e=>setEditSex(e.target.value as 'F'|'M')} className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white p-3 font-normal"><option value="F">Msichana</option><option value="M">Mvulana</option></select></label>
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 text-sm"><div><p className="text-xs text-slate-500">Kidato</p><p className="font-semibold text-slate-800">{forms.find(f=>f.id===editingStudent.form_id)?.name || '—'}</p></div><div><p className="text-xs text-slate-500">Mwaka</p><p className="font-semibold text-slate-800">{editingStudent.academic_year}</p></div></div>
            <section className="rounded-xl border border-indigo-100 p-3">
              <div className="mb-2 flex items-center justify-between gap-2"><h3 className="font-bold text-slate-900">Masomo ya mwanafunzi</h3><span className="rounded-full bg-indigo-50 px-2 py-1 text-xs font-bold text-indigo-700">{editSubjectIds.length} yamechaguliwa</span></div>
              {editSubjectsLoading ? <p className="py-4 text-center text-sm text-slate-500">Inapakia masomo…</p> : <div className="grid max-h-56 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">{subjects.map(subject => {
                const isRequired = editingStudent.cohort_start_year != null && editingStudent.cohort_start_year >= 2025 && newCurriculumRequiredNames.includes(subject.name)
                const checked = editSubjectIds.includes(subject.id) || isRequired
                return <label key={subject.id} className={`flex items-start gap-2 rounded-lg border p-2 text-sm ${isRequired?'border-emerald-200 bg-emerald-50':'border-slate-200 bg-white'}`}><input type="checkbox" checked={checked} disabled={isRequired || editSubjectsLoading} onChange={e=>setEditSubjectIds(current=>e.target.checked?[...current,subject.id]:current.filter(id=>id!==subject.id))} className="mt-0.5"/><span className="min-w-0"><span className="font-medium text-slate-800">{subject.name}</span>{isRequired&&<span className="ml-1 block text-[11px] font-semibold text-emerald-700">Somo la lazima</span>}</span></label>
              })}</div>}
              <p className="mt-2 text-xs leading-5 text-slate-500">Weka tiki kuongeza somo; ondoa tiki kuondoa usajili wa somo kwa mwaka huu. Masomo sita ya lazima ya mtaala mpya yanalindwa yasifutwe.</p>
            </section>
            <p className="text-xs leading-5 text-slate-500">Kubadilisha masomo hapa hakuondoi matokeo yaliyokwisha hifadhiwa. Kidato, mwaka na namba ya mwanafunzi haviwezi kubadilishwa kwenye dirisha hili.</p>
          </div>
          <div className="flex flex-col-reverse gap-2 border-t border-slate-100 bg-slate-50 p-4 sm:flex-row sm:justify-end"><button type="button" onClick={()=>setEditingStudent(null)} disabled={editBusy} className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700">Ghairi</button><button type="submit" disabled={editBusy} className="rounded-xl bg-indigo-700 px-5 py-3 text-sm font-semibold text-white shadow-sm disabled:opacity-50">{editBusy?'Inahifadhi…':'Hifadhi mabadiliko'}</button></div>
        </form>
      </div>}

      {activeService==='subjects' && <section className="rounded-2xl border border-violet-100 bg-white p-4 shadow-sm sm:p-5"><h2 className="mb-4 font-bold text-slate-900">Ongeza masomo ya ziada kwa wanafunzi waliopo</h2><details className="rounded-xl border p-4">
            <summary className="cursor-pointer font-semibold text-slate-800">Ongeza masomo kwa wanafunzi waliopo (Excel B)</summary>
            <div className="mt-4 space-y-3">
              <p className="text-sm text-slate-600">Hii haitengenezi wanafunzi wapya. Inalinganisha majina na orodha ya wanafunzi wa kidato na mwaka uliochagua.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex gap-2 rounded-xl border p-3 text-sm"><input type="radio" checked={subjectImportMode==='single'} onChange={()=>{setSubjectImportMode('single');setSubjectImportRows([])}}/><span><b>Somo moja</b><span className="block text-xs text-slate-500">Kwa mfano Physics pekee.</span></span></label>
                <label className="flex gap-2 rounded-xl border p-3 text-sm"><input type="radio" checked={subjectImportMode==='matrix'} onChange={()=>{setSubjectImportMode('matrix');setSubjectImportRows([])}}/><span><b>Jedwali la masomo</b><span className="block text-xs text-slate-500">Faili moja lenye tiki za masomo.</span></span></label>
              </div>
              {subjectImportMode==='single'&&<label className="block text-sm font-medium">Somo<select className="mt-1 w-full rounded-xl border p-3" value={subjectImportId} onChange={e=>setSubjectImportId(e.target.value)}><option value="">Chagua somo</option>{optionalSubjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
              <p className="rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-600">{subjectImportMode==='single'?'Excel iwe na Jina na Jinsia; wanafunzi wataongezewa somo ulilochagua.':'Excel iwe na Jina, Jinsia na safu za masomo. Weka ✓, X, 1 au Ndiyo kwenye masomo anayochagua. Safu tupu hazifuti uchaguzi wa awali.'}</p>
              <input ref={subjectFileRef} type="file" accept=".xlsx,.xls" onChange={e=>e.target.files?.[0]&&parseSubjectWorkbook(e.target.files[0])} className="block w-full text-sm"/>
              {subjectImportRows.length>0&&<div className="space-y-3"><p className="text-sm font-semibold">{subjectImportRows.length} wanafunzi wamefananishwa na orodha.</p><div className="max-h-52 overflow-auto rounded-lg border"><table className="w-full text-sm"><thead className="bg-slate-50"><tr><th className="p-2 text-left">Jina</th><th className="p-2">Masomo</th></tr></thead><tbody>{subjectImportRows.slice(0,100).map((r,i)=><tr key={i} className="border-t"><td className="p-2">{r.full_name}</td><td className="p-2">{r.subject_ids.map(id=>subjects.find(s=>s.id===id)?.name).filter(Boolean).join(', ')}</td></tr>)}</tbody></table></div><button disabled={busy||!formId} onClick={importSubjectRows} className="w-full rounded-xl bg-indigo-700 px-5 py-3 font-semibold text-white disabled:opacity-50">{busy?'Inahifadhi…':'Thibitisha na hifadhi masomo'}</button></div>}
              <p className="text-xs text-amber-700">Masomo mapya yanawekwa Pending Approval. Miunganisho iliyopo haifutwi.</p>
            </div>
          </details></section>}

      {activeService==='progression' && <section className="rounded-2xl border border-amber-200 bg-white p-4 shadow-sm sm:p-5"><h2 className="mb-4 font-bold text-slate-900">Uendelezaji wa kidato</h2><details className="rounded-xl border border-amber-200 bg-amber-50/40 p-4">
            <summary className="cursor-pointer font-semibold text-slate-800">Uendelezaji wa kidato kwenda mwaka unaofuata</summary>
            <div className="mt-3 space-y-3"><p className="text-sm leading-6 text-slate-600">Hii ni kazi ya kila mwaka, si ya usajili wa kawaida. Mfumo huhamisha Form 1→2, Form 2→3 na Form 3→4, huhifadhi historia na masomo ya miaka iliyopita, na kuweka Form Four kuwa inactive.</p><p className="text-xs font-semibold text-amber-800">Tahadhari: hatua hii inahusu wanafunzi wote hai wa mwaka uliochaguliwa.</p><button type="button" onClick={advanceAcademicYear} disabled={progressionBusy || loading} className="w-full rounded-xl bg-amber-700 px-5 py-3 font-semibold text-white disabled:opacity-50">{progressionBusy ? "Inaendeleza wanafunzi…" : "Endeleza " + academicYear + " kwenda " + (Number(academicYear)+1)}</button></div>
          </details></section>}
    </div>
  </AppLayout>
}