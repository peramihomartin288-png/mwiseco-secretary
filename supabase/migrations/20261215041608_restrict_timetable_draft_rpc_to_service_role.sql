-- Timetable writes are routed through the authenticated Secretary Edge Function.
-- The Edge Function uses the service role; browser roles must not call this RPC directly.
revoke all on function public.save_timetable_draft(uuid, uuid, text, text[], text, jsonb) from public, anon, authenticated;
grant execute on function public.save_timetable_draft(uuid, uuid, text, text[], text, jsonb) to service_role;
