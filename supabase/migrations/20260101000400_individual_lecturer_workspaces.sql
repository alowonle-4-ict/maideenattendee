alter table public.institutions
  add column if not exists is_personal_workspace boolean not null default false;
