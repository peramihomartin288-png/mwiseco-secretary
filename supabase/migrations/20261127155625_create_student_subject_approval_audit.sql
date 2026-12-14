
create table if not exists public.student_subject_approval_history (
  id uuid primary key default gen_random_uuid(),
  student_subject_id uuid not null,
  student_id uuid not null,
  subject_id uuid not null,
  academic_year text not null,
  previous_status text not null,
  new_status text not null check (new_status in ('approved','rejected')),
  reviewed_by_profile_id uuid not null references public.profiles(id),
  reviewer_name text not null,
  note text,
  reviewed_at timestamptz not null default now()
);

create index if not exists student_subject_approval_history_enrollment_idx
  on public.student_subject_approval_history(student_subject_id, reviewed_at desc);
create index if not exists student_subject_approval_history_reviewer_idx
  on public.student_subject_approval_history(reviewed_by_profile_id, reviewed_at desc);

alter table public.student_subject_approval_history enable row level security;
revoke all on public.student_subject_approval_history from anon, authenticated;
grant all on public.student_subject_approval_history to service_role;

create or replace function public.review_student_subject_enrollment(
  p_enrollment_id uuid,
  p_reviewer_profile_id uuid,
  p_reviewer_name text,
  p_new_status text,
  p_note text default null
) returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_row public.student_subjects%rowtype;
begin
  if p_new_status not in ('approved','rejected') then
    raise exception 'Invalid review status';
  end if;

  update public.student_subjects
     set approval_status = p_new_status,
         approved_at = now(),
         approved_by = p_reviewer_profile_id::text,
         approval_note = nullif(left(trim(coalesce(p_note,'')),1000),'')
   where id = p_enrollment_id
     and approval_status = 'pending'
   returning * into v_row;

  if not found then
    raise exception 'Pending enrollment not found or already reviewed';
  end if;

  insert into public.student_subject_approval_history (
    student_subject_id, student_id, subject_id, academic_year,
    previous_status, new_status, reviewed_by_profile_id, reviewer_name, note
  ) values (
    v_row.id, v_row.student_id, v_row.subject_id, v_row.academic_year,
    'pending', p_new_status, p_reviewer_profile_id, left(trim(p_reviewer_name),180),
    nullif(left(trim(coalesce(p_note,'')),1000),'')
  );

  return jsonb_build_object('ok', true, 'enrollment_id', v_row.id, 'status', p_new_status);
end;
$$;

revoke all on function public.review_student_subject_enrollment(uuid,uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.review_student_subject_enrollment(uuid,uuid,text,text,text) to service_role;
