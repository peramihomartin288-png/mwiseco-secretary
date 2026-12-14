
alter function public.generate_student_roll_number() security invoker;
revoke all on function public.generate_student_roll_number() from public, anon, authenticated;
grant execute on function public.generate_student_roll_number() to service_role;
