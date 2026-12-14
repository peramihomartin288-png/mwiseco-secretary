
alter table public.settings
  add column if not exists motto_en text,
  add column if not exists about_short_en text,
  add column if not exists headmaster_message_en text;

alter table public.announcements
  add column if not exists title_en text,
  add column if not exists content_en text;

alter table public.events
  add column if not exists title_en text,
  add column if not exists description_en text;

alter table public.profiles
  add column if not exists role_en text,
  add column if not exists subject_en text,
  add column if not exists bio_en text;

alter table public.library
  add column if not exists title_en text,
  add column if not exists subject_en text;

alter table public.subjects
  add column if not exists name_en text;
