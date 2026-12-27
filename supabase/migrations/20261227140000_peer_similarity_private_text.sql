-- Server-only extracted text for peer similarity checks.
-- RLS is enabled and no browser role has table privileges.
create table if not exists public.peer_submission_texts (
  submission_id uuid primary key references public.submissions(id) on delete cascade,
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  extracted_text text not null,
  updated_at timestamptz not null default now()
);
alter table public.peer_submission_texts enable row level security;
revoke all on table public.peer_submission_texts from public, anon, authenticated;
grant select, insert, update, delete on table public.peer_submission_texts to service_role;
