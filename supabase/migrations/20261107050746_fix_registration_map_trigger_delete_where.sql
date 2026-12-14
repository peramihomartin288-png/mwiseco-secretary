
do $block$
declare
  v_definition text;
  v_old text := 'delete from public.student_registration_map;';
  v_new text := 'delete from public.student_registration_map where form in (select distinct form from public.results_school where nullif(trim(form), '''') is not null);';
begin
  v_definition := pg_get_functiondef('private.refresh_student_registration_numbers()'::regprocedure);
  if position(v_old in v_definition) = 0 then
    raise exception 'Expected unscoped delete not found; migration stopped';
  end if;
  v_definition := replace(v_definition, v_old, v_new);
  execute v_definition;
end
$block$;
