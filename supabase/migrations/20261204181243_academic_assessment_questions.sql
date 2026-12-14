-- Assessment question bank and atomic assessment creation.
create table if not exists public.academic_assessment_questions (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.academic_assessments(id) on delete cascade,
  question_number integer not null check (question_number between 1 and 200),
  question_text text not null check (char_length(trim(question_text)) between 2 and 3000),
  question_type text not null check (question_type in ('multiple_choice','short_answer','true_false')),
  options jsonb not null default '[]'::jsonb check (jsonb_typeof(options) = 'array'),
  answer_key text not null default '' check (char_length(answer_key) <= 3000),
  marks numeric(8,2) not null check (marks > 0 and marks <= 1000),
  created_at timestamptz not null default now(),
  unique (assessment_id, question_number)
);
create index if not exists academic_assessment_questions_assessment_idx
  on public.academic_assessment_questions(assessment_id, question_number);
alter table public.academic_assessment_questions enable row level security;
revoke all on public.academic_assessment_questions from anon, authenticated;
grant all on public.academic_assessment_questions to service_role;

create or replace function public.create_academic_assessment_with_questions(
  p_assessment jsonb,
  p_questions jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_assessment public.academic_assessments;
  v_question jsonb;
  v_index integer := 0;
  v_total numeric(8,2) := 0;
begin
  if jsonb_typeof(p_questions) is distinct from 'array' then
    raise exception 'Assessment questions must be a JSON array';
  end if;
  if jsonb_array_length(p_questions) < 1 or jsonb_array_length(p_questions) > 200 then
    raise exception 'Assessment must contain between 1 and 200 questions';
  end if;

  for v_question in select value from jsonb_array_elements(p_questions)
  loop
    v_index := v_index + 1;
    if length(trim(coalesce(v_question->>'question_text',''))) < 2
       or length(coalesce(v_question->>'question_text','')) > 3000
       or coalesce(v_question->>'question_type','') not in ('multiple_choice','short_answer','true_false')
       or coalesce((v_question->>'marks')::numeric,0) <= 0
       or coalesce((v_question->>'marks')::numeric,0) > 1000 then
      raise exception 'Invalid question at position %', v_index;
    end if;
    if v_question->>'question_type' = 'multiple_choice' then
      if jsonb_typeof(v_question->'options') is distinct from 'array' then
        raise exception 'Multiple choice question % options must be an array', v_index;
      end if;
      if jsonb_array_length(v_question->'options') < 2
         or jsonb_array_length(v_question->'options') > 6
         or not ((v_question->'options') @> jsonb_build_array(to_jsonb(v_question->>'answer_key'))) then
        raise exception 'Multiple choice question % needs 2-6 options and a valid answer', v_index;
      end if;
    elsif v_question->>'question_type' = 'true_false' then
      if coalesce(v_question->>'answer_key','') not in ('Kweli','Si kweli') then
        raise exception 'True/false question % needs a valid answer', v_index;
      end if;
    end if;
    v_total := v_total + (v_question->>'marks')::numeric;
  end loop;

  if round(v_total,2) <> round((p_assessment->>'max_score')::numeric,2) then
    raise exception 'Maximum score must equal the sum of question marks';
  end if;

  insert into public.academic_assessments (
    group_id, created_by, title, assessment_type, instructions, due_at, max_score, status
  ) values (
    (p_assessment->>'group_id')::uuid,
    (p_assessment->>'created_by')::uuid,
    p_assessment->>'title',
    p_assessment->>'assessment_type',
    coalesce(p_assessment->>'instructions',''),
    nullif(p_assessment->>'due_at','')::timestamptz,
    v_total,
    'published'
  ) returning * into v_assessment;

  v_index := 0;
  for v_question in select value from jsonb_array_elements(p_questions)
  loop
    v_index := v_index + 1;
    insert into public.academic_assessment_questions (
      assessment_id, question_number, question_text, question_type, options, answer_key, marks
    ) values (
      v_assessment.id,
      v_index,
      trim(v_question->>'question_text'),
      v_question->>'question_type',
      coalesce(v_question->'options','[]'::jsonb),
      coalesce(v_question->>'answer_key',''),
      (v_question->>'marks')::numeric
    );
  end loop;

  return jsonb_build_object(
    'assessment', to_jsonb(v_assessment),
    'questions', (
      select coalesce(jsonb_agg(to_jsonb(q) order by q.question_number),'[]'::jsonb)
      from public.academic_assessment_questions q where q.assessment_id = v_assessment.id
    )
  );
end;
$$;
revoke all on function public.create_academic_assessment_with_questions(jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.create_academic_assessment_with_questions(jsonb,jsonb) to service_role;
