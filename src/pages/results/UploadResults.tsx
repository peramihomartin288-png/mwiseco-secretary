import { useState, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import Papa from 'papaparse'
import { supabase } from '../../lib/supabase'
import AppLayout from '../../components/layout/AppLayout'

export default function UploadResults() {
  const navigate = useNavigate()
  const [step, setStep] = useState(1)
  const [category, setCategory] = useState<'NECTA' | 'SHULE' | null>(null)
  const [examType, setExamType] = useState('')
  const [form, setForm] = useState('')
  const [schoolNumber, setSchoolNumber] = useState('')
  const [year, setYear] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [isProcessing, setIsProcessing] = useState(false)
  const [isDragging, setIsDragging] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Toast
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null)
  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToast({ message, type })
    setTimeout(() => setToast(null), 4000)
  }

  // Download Template
  const downloadTemplate = () => {
    let headers = ''
    if (category === 'NECTA') {
      headers = 'exam_number,sex,points,division,subjects\n'
      headers += 'S3375/0001,F,29,IV,"{""CIV"":""F"",""HIST"":""D""}"\n'
    } else {
      headers = 'student_name,student_number,sex,points,division,subjects\n'
      headers += 'Juma Bakari,MW/0001,M,25,III,"{""HISABATI"":""B"",""ENGL"":""C""}"\n'
    }
    
    const blob = new Blob([headers], { type: 'text/csv' })
    const url = window.URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `template_${category}_${examType || form}.csv`
    a.click()
    showToast('Template imepakuliwa!', 'success')
  }

  // Process File
  const processFile = (selectedFile: File) => {
    if (!selectedFile.name.endsWith('.csv')) {
      showToast('Tafadhali chagua faili la CSV', 'error')
      return
    }
    setFile(selectedFile)
  }

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0]
    if (selectedFile) processFile(selectedFile)
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
    const droppedFile = e.dataTransfer.files?.[0]
    if (droppedFile) processFile(droppedFile)
  }

  const resetFile = () => {
    setFile(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  // Upload & Process
  const handleUpload = () => {
    if (!file) {
      showToast('Tafadhali chagua faili la CSV kwanza', 'error')
      return
    }

    setIsProcessing(true)

    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (results) => {
        const data = results.data as any[]

        let divCounts: any = { I: 0, II: 0, III: 0, IV: 0, 0: 0, REFERRED: 0 }
        let totalPoints = 0
        let totalPassed = 0

        const tableName = category === 'NECTA' ? 'results_necta' : 'results_school'

        const insertData = data.map(row => {
          const div = row.division?.trim().toUpperCase()
          if (div in divCounts) divCounts[div]++
          if (div !== '0' && div !== 'REFERRED') totalPassed++
          totalPoints += parseFloat(row.points) || 0

          let subjObj = {}
          try { subjObj = JSON.parse(row.subjects) } catch (e) {}

          if (category === 'NECTA') {
            return {
              exam_number: row.exam_number,
              exam_type: examType,
              year: year,
              school_number: schoolNumber,
              sex: row.sex,
              points: row.points,
              division: row.division,
              subjects: subjObj
            }
          } else {
            return {
              student_name: row.student_name,
              student_number: row.student_number,
              exam_type: examType,
              form: form,
              year: year,
              sex: row.sex,
              points: row.points,
              division: row.division,
              subjects: subjObj
            }
          }
        })

        // 1. Insert Results
        const { error: insertError } = await supabase.from(tableName).insert(insertData)

        if (insertError) {
          showToast('Kosa la kuingiza matokeo: ' + insertError.message, 'error')
          setIsProcessing(false)
          return
        }

        // 2. Calculate GPA
        const gpa = data.length > 0 ? (totalPoints / data.length).toFixed(4) : '0'

        // 3. Save Centre Summary
        const centreData = {
          school_number: schoolNumber || 'S3375',
          exam_type: category === 'NECTA' ? examType : `${form} - ${examType}`,
          year: year,
          total_passed: totalPassed,
          centre_gpa: gpa,
          div_1: divCounts['I'],
          div_2: divCounts['II'],
          div_3: divCounts['III'],
          div_4: divCounts['IV'],
          div_0: divCounts['0'] + divCounts['REFERRED']
        }

        const { data: existing } = await supabase
          .from('exam_centres')
          .select('id')
          .eq('school_number', centreData.school_number)
          .eq('exam_type', centreData.exam_type)
          .eq('year', centreData.year)
          .maybeSingle()

        if (existing) {
          await supabase.from('exam_centres').update(centreData).eq('id', existing.id)
        } else {
          await supabase.from('exam_centres').insert([centreData])
        }

        setIsProcessing(false)
        showToast(`${data.length} matokeo yameingizwa kikamilifu!`, 'success')
        
        setTimeout(() => navigate('/dashboard/results'), 1500)
      }
    })
  }

  const stepLabels = ['Aina', category === 'NECTA' ? 'Mtihani' : 'Kidato', 'Pakia']
  const currentStepNum = step === 3 && file ? 4 : step

  return (
    <AppLayout>
      <div className="max-w-4xl mx-auto space-y-6 animate-fade-in">
        
        {/* Toast */}
        {toast && (
          <div className={`fixed top-4 right-4 z-[100] flex items-center gap-3 px-5 py-3.5 rounded-xl shadow-2xl border backdrop-blur-xl animate-slide-down ${
            toast.type === 'success' ? 'bg-emerald-50/95 border-emerald-200 text-emerald-800' :
            toast.type === 'error' ? 'bg-red-50/95 border-red-200 text-red-800' :
            'bg-blue-50/95 border-blue-200 text-blue-800'
          }`}>
            <svg className="w-5 h-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d={
                toast.type === 'success' ? "M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" :
                toast.type === 'error' ? "M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" :
                "M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
              } />
            </svg>
            <span className="text-sm font-medium">{toast.message}</span>
          </div>
        )}

        {/* Header */}
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-indigo-900 via-indigo-800 to-purple-900 p-6 sm:p-8 shadow-lg shadow-indigo-900/20">
          <div className="absolute -top-20 -right-20 w-64 h-64 bg-purple-400/20 rounded-full blur-3xl"></div>
          <div className="absolute -bottom-20 -left-10 w-56 h-56 bg-indigo-400/20 rounded-full blur-3xl"></div>

          <div className="relative">
            <button 
              onClick={() => navigate('/dashboard/results')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 mb-4 text-xs font-semibold text-indigo-200 bg-white/10 hover:bg-white/20 border border-white/20 rounded-lg backdrop-blur transition"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M15 19l-7-7 7-7" />
              </svg>
              Rudi
            </button>

            <div className="flex items-center gap-2 mb-2.5">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-purple-500/20 border border-purple-400/30 text-[10px] font-bold text-purple-300 uppercase tracking-wider backdrop-blur-sm">
                <span className="w-1.5 h-1.5 rounded-full bg-purple-400 animate-pulse"></span>
                Upload Matokeo
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
              Pakia Matokeo ya CSV
            </h1>
            <p className="text-indigo-100/80 text-sm mt-1.5 font-medium">
              Pakia faili la CSV na mfumo utahesabu GPA na Division kiotomatiki.
            </p>
          </div>
        </div>

        {/* Progress Steps */}
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            {[
              { step: 1, label: stepLabels[0] },
              { step: 2, label: stepLabels[1] },
              { step: 3, label: stepLabels[2] }
            ].map((s, i) => {
              const isActive = s.step === currentStepNum || (s.step === 3 && currentStepNum === 4)
              const isDone = s.step < currentStepNum
              return (
                <div key={s.step} className="flex items-center flex-1">
                  <div className="flex items-center gap-2 sm:gap-3">
                    <div className={`flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-full font-bold text-xs transition-all ${
                      isDone ? 'bg-emerald-500 text-white shadow-md shadow-emerald-500/30' :
                      isActive ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/30 ring-4 ring-indigo-100' :
                      'bg-slate-100 text-slate-400'
                    }`}>
                      {isDone ? (
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M5 13l4 4L19 7" />
                        </svg>
                      ) : (
                        s.step
                      )}
                    </div>
                    <div className="hidden sm:block">
                      <p className={`text-[10px] font-bold uppercase tracking-widest ${isActive ? 'text-indigo-600' : 'text-slate-400'}`}>
                        Hatua {s.step}
                      </p>
                      <p className={`text-xs font-semibold ${isActive ? 'text-slate-800' : isDone ? 'text-emerald-600' : 'text-slate-400'}`}>
                        {s.label}
                      </p>
                    </div>
                  </div>
                  {i < 2 && (
                    <div className={`flex-1 h-0.5 mx-2 sm:mx-3 rounded-full transition-all ${
                      s.step < currentStepNum ? 'bg-emerald-400' : 'bg-slate-200'
                    }`}></div>
                  )}
                </div>
              )
            })}
          </div>
        </div>

        {/* Main Content */}
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          
          {/* STEP 1: Category */}
          {step === 1 && (
            <div className="p-6">
              <div className="flex items-center gap-2 mb-4">
                <div className="w-8 h-8 rounded-lg bg-indigo-100 border border-indigo-200 flex items-center justify-center text-indigo-700 font-bold text-xs">1</div>
                <div>
                  <h2 className="text-sm font-bold text-slate-800">Chagua Aina ya Matokeo</h2>
                  <p className="text-[10px] text-slate-500">NECTA au Shule</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button 
                  onClick={() => { setCategory('NECTA'); setStep(2); }} 
                  className="group relative overflow-hidden rounded-xl border-2 border-slate-200 hover:border-indigo-400 hover:bg-indigo-50 p-5 text-left transition-all"
                >
                  <div className="w-10 h-10 rounded-lg bg-slate-100 group-hover:bg-indigo-100 text-slate-500 group-hover:text-indigo-600 flex items-center justify-center mb-3 transition">
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                  </div>
                  <h3 className="text-sm font-bold text-slate-800">Matokeo ya NECTA</h3>
                  <p className="text-[10px] text-slate-500 mt-0.5">CSEE, FTNA</p>
                </button>

                <button 
                  onClick={() => { setCategory('SHULE'); setStep(2); }} 
                  className="group relative overflow-hidden rounded-xl border-2 border-slate-200 hover:border-indigo-400 hover:bg-indigo-50 p-5 text-left transition-all"
                >
                  <div className="w-10 h-10 rounded-lg bg-slate-100 group-hover:bg-indigo-100 text-slate-500 group-hover:text-indigo-600 flex items-center justify-center mb-3 transition">
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                    </svg>
                  </div>
                  <h3 className="text-sm font-bold text-slate-800">Matokeo ya Shule</h3>
                  <p className="text-[10px] text-slate-500 mt-0.5">Internal Exams</p>
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: Exam Type / Form */}
          {step === 2 && (
            <div className="p-6">
              <div className="flex items-center gap-2 mb-4">
                <div className="w-8 h-8 rounded-lg bg-indigo-100 border border-indigo-200 flex items-center justify-center text-indigo-700 font-bold text-xs">2</div>
                <div>
                  <h2 className="text-sm font-bold text-slate-800">
                    Chagua {category === 'NECTA' ? 'Aina ya Mtihani' : 'Kidato'}
                  </h2>
                  <p className="text-[10px] text-slate-500">{category === 'NECTA' ? 'CSEE au FTNA' : 'Form 1 - Form 4'}</p>
                </div>
              </div>

              <div className="flex gap-2 flex-wrap">
                {category === 'NECTA' ? (
                  ['CSEE', 'FTNA'].map(type => (
                    <button 
                      key={type} 
                      onClick={() => { setExamType(type); setStep(3); }} 
                      className="group flex items-center gap-2 px-5 py-3 border-2 border-slate-200 rounded-xl font-bold text-slate-700 hover:border-indigo-400 hover:bg-indigo-50 transition-all"
                    >
                      <svg className="w-4 h-4 text-indigo-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      {type}
                    </button>
                  ))
                ) : (
                  ['Form 1', 'Form 2', 'Form 3', 'Form 4'].map(f => (
                    <button 
                      key={f} 
                      onClick={() => { setForm(f); setStep(3); }} 
                      className="group flex items-center gap-2 px-5 py-3 border-2 border-slate-200 rounded-xl font-bold text-slate-700 hover:border-indigo-400 hover:bg-indigo-50 transition-all"
                    >
                      <svg className="w-4 h-4 text-indigo-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
                      </svg>
                      {f}
                    </button>
                  ))
                )}
              </div>

              <button 
                onClick={() => setStep(1)}
                className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-700 transition"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M15 19l-7-7 7-7" />
                </svg>
                Rudi nyuma
              </button>
            </div>
          )}

          {/* STEP 3: Upload */}
          {step === 3 && (
            <div className="p-6">
              <div className="flex items-center gap-2 mb-4">
                <div className="w-8 h-8 rounded-lg bg-indigo-100 border border-indigo-200 flex items-center justify-center text-indigo-700 font-bold text-xs">3</div>
                <div>
                  <h2 className="text-sm font-bold text-slate-800">Jaza Taarifa & Pakia Faili</h2>
                  <p className="text-[10px] text-slate-500">CSV format · Tutahesabu GPA</p>
                </div>
              </div>

              {/* Info Fields */}
              <div className="grid grid-cols-2 gap-3 mb-5">
                {category === 'NECTA' ? (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-widest">
                      Namba ya Shule <span className="text-red-500">*</span>
                    </label>
                    <input 
                      type="text" 
                      value={schoolNumber} 
                      onChange={e => setSchoolNumber(e.target.value)} 
                      placeholder="S3375" 
                      className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 focus:bg-white outline-none text-sm transition-all"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-widest">
                      Aina ya Mtihani <span className="text-red-500">*</span>
                    </label>
                    <input 
                      type="text" 
                      value={examType} 
                      onChange={e => setExamType(e.target.value)} 
                      placeholder="Midterm"
                      className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 focus:bg-white outline-none text-sm transition-all"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-widest">
                    Mwaka <span className="text-red-500">*</span>
                  </label>
                  <input 
                    type="text" 
                    value={year} 
                    onChange={e => setYear(e.target.value)} 
                    placeholder="2024"
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 focus:bg-white outline-none text-sm transition-all"
                  />
                </div>
              </div>

              {/* Excel reminder shown after all required details are entered */}
              {((category === 'NECTA' && schoolNumber.trim() && year.trim()) ||
                (category === 'SHULE' && examType.trim() && year.trim() && form.trim())) && (
                <div className="mb-5 rounded-xl border-2 border-amber-400 bg-amber-50 p-4 shadow-sm">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
                      <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v3m0 4h.01M10.29 3.86l-7.1 12.3A2 2 0 004.92 19h14.16a2 2 0 001.73-2.84l-7.1-12.3a2 2 0 00-3.46 0z" />
                      </svg>
                    </div>
                    <div>
                      <p className="text-sm font-extrabold uppercase tracking-wide text-amber-900">
                        Muhimu: Usisahau kuweka faili la Excel
                      </p>
                      <p className="mt-1 text-sm font-medium leading-relaxed text-amber-800">
                        Umekamilisha kujaza taarifa za mtihani. Hatua inayofuata ni kuchagua na kupakia faili la matokeo ya Excel (.xlsx) kwenye eneo la kupakia faili hapa chini.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Template Download */}
              <div className="bg-indigo-50 border border-indigo-100 rounded-xl p-4 mb-4">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-lg bg-indigo-100 border border-indigo-200 flex items-center justify-center flex-shrink-0">
                    <svg className="w-4 h-4 text-indigo-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                  </div>
                  <div className="flex-1">
                    <p className="text-xs font-bold text-indigo-900 mb-1">Pakua Template ya CSV</p>
                    <p className="text-[10px] text-indigo-700 mb-2">Tumia template sahihi ili mfumo usome data vizuri.</p>
                    <button 
                      onClick={downloadTemplate} 
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-indigo-100 border border-indigo-200 rounded-lg text-xs font-bold text-indigo-700 transition"
                    >
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                      </svg>
                      Pakua Template
                    </button>
                  </div>
                </div>
              </div>

              {/* Upload Area */}
              {!file ? (
                <div 
                  onDragOver={(e) => { e.preventDefault(); setIsDragging(true) }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-all ${
                    isDragging 
                      ? 'border-indigo-500 bg-indigo-50 scale-[1.02]' 
                      : 'border-slate-300 bg-slate-50 hover:border-indigo-400 hover:bg-indigo-50/50'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv"
                    onChange={handleFileSelect}
                    className="hidden"
                  />
                  <div className="w-14 h-14 mx-auto mb-3 rounded-full bg-indigo-100 flex items-center justify-center">
                    <svg className="w-7 h-7 text-indigo-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 16a4 4 0 01-.755-7.956A5.5 5.5 0 0117.5 9c0 3.5-2.5 6-5.5 6H7z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 12v9m0 0l-3-3m3 3l3-3" />
                    </svg>
                  </div>
                  <p className="text-sm font-bold text-slate-800 mb-1">
                    {isDragging ? 'Achia faili hapa' : 'Bonyeza au buruta faili hapa'}
                  </p>
                  <p className="text-xs text-slate-500">CSV pekee · Kiwango cha juu 10MB</p>
                </div>
              ) : (
                <div className="bg-emerald-50 border-2 border-emerald-200 rounded-xl p-4">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-lg bg-emerald-100 flex items-center justify-center flex-shrink-0">
                      <svg className="w-5 h-5 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-emerald-900 truncate">{file.name}</p>
                      <p className="text-xs text-emerald-700">{(file.size / 1024).toFixed(1)} KB · Tayari kupakiwa</p>
                    </div>
                    <button
                      onClick={resetFile}
                      disabled={isProcessing}
                      className="p-1.5 text-red-600 hover:bg-red-100 rounded-lg transition disabled:opacity-50"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </div>
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex justify-between gap-3 mt-5 pt-4 border-t border-slate-100">
                <button 
                  onClick={() => setStep(2)}
                  disabled={isProcessing}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition disabled:opacity-50"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M15 19l-7-7 7-7" />
                  </svg>
                  Rudi
                </button>
                <button 
                  onClick={handleUpload}
                  disabled={!file || isProcessing}
                  className="group relative inline-flex items-center gap-2 px-6 py-2.5 rounded-xl font-bold text-white overflow-hidden shadow-md hover:shadow-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <div className="absolute inset-0 bg-gradient-to-r from-indigo-700 to-purple-600 group-hover:from-indigo-600 group-hover:to-purple-500 transition-all duration-300"></div>
                  <span className="relative flex items-center gap-2 text-sm">
                    {isProcessing ? (
                      <>
                        <svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24">
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
                        </svg>
                        Inachakata...
                      </>
                    ) : (
                      <>
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 16a4 4 0 01-.755-7.956A5.5 5.5 0 0117.5 9c0 3.5-2.5 6-5.5 6H7z" />
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 12v9m0 0l-3-3m3 3l3-3" />
                        </svg>
                        Pakia & Hesabu
                      </>
                    )}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <style>{`
        @keyframes fade-in {
          from { opacity: 0; transform: translateY(12px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes slide-down {
          from { opacity: 0; transform: translateY(-20px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .animate-fade-in { animation: fade-in 0.6s cubic-bezier(0.16, 1, 0.3, 1); }
        .animate-slide-down { animation: slide-down 0.4s cubic-bezier(0.16, 1, 0.3, 1); }
      `}</style>
    </AppLayout>
  )
}
