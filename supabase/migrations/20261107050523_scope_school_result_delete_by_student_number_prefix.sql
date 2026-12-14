
create or replace function public.delete_school_result_group(
  p_exam_type text,
  p_year text,
  p_form text,
  p_school_number text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  deleted_student_rows integer := 0;
  deleted_centre_rows integer := 0;
begin
  if nullif(trim(p_exam_type), '') is null
     or nullif(trim(p_year), '') is null
     or length(trim(p_year)) <> 4
     or trim(p_year) !~ '^[0-9]{4}$'
     or nullif(trim(p_form), '') is null
     or nullif(trim(p_school_number), '') is null then
    raise exception 'Taarifa za kundi la matokeo hazijakamilika';
  end if;

  delete from public.results_school
  where exam_type = p_exam_type
    and year = p_year
    and form = p_form
    and student_number like trim(p_school_number) || '/%';
  get diagnostics deleted_student_rows = row_count;

  delete from public.exam_centres
  where exam_type = p_exam_type
    and year = p_year
    and form = p_form
    and school_number = p_school_number;
  get diagnostics deleted_centre_rows = row_count;

  return jsonb_build_object(
    'deleted_student_rows', deleted_student_rows,
    'deleted_centre_rows', deleted_centre_rows
  );
end;
$function$;

revoke all on function public.delete_school_result_group(text, text, text, text) from public, anon, authenticated;
grant execute on function public.delete_school_result_group(text, text, text, text) to service_role;
