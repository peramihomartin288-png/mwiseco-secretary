alter table public.results_school drop constraint if exists results_school_exam_type_check;
alter table public.results_school add constraint results_school_exam_type_check check (exam_type = any (array[
'March','June','October','December','Other',
'Form 1 - Midterm','Form 1 - Terminal','Form 1 - Midannual','Form 1 - Annual','Form 1 - Other','Form 1 - MOCK',
'Form 2 - Midterm','Form 2 - Terminal','Form 2 - Midannual','Form 2 - Annual','Form 2 - Other','Form 2 - MOCK',
'Form 3 - Midterm','Form 3 - Terminal','Form 3 - Midannual','Form 3 - Annual','Form 3 - Other','Form 3 - MOCK',
'Form 4 - Midterm','Form 4 - Terminal','Form 4 - Midannual','Form 4 - Annual','Form 4 - Other','Form 4 - MOCK'
]));