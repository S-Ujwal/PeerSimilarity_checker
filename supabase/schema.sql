-- PeerSimilarity Checker reference schema for a fresh Supabase project.
-- Apply only to a fresh project. Live connected project already has these objects/policies.
create extension if not exists pgcrypto;
create or replace function public.is_peer_admin()
returns boolean language sql stable set search_path=public
as $$ select coalesce((auth.jwt()->'app_metadata'->>'role')='admin',false) $$;

create table public.profiles(
 user_id uuid primary key references auth.users(id) on delete cascade,
 display_name text not null default '',
 created_at timestamptz not null default now()
);
create table public.groups(
 id uuid primary key default gen_random_uuid(),
 name text not null,
 join_code text not null unique,
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now()
);
create table public.group_members(
 group_id uuid not null references public.groups(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 joined_at timestamptz not null default now(),
 primary key(group_id,user_id)
);
create table public.assignments(
 id uuid primary key default gen_random_uuid(),
 group_id uuid not null references public.groups(id) on delete cascade,
 title text not null,
 description text not null default '',
 due_at timestamptz,
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now()
);
create table public.submissions(
 id uuid primary key default gen_random_uuid(),
 assignment_id uuid not null references public.assignments(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 storage_path text not null unique,
 original_name text not null,
 status text not null default 'uploaded' check(status in ('uploaded','processing','completed','failed')),
 submitted_at timestamptz not null default now()
);
create table public.similarity_reports(
 id uuid primary key default gen_random_uuid(),
 assignment_id uuid not null references public.assignments(id) on delete cascade,
 pair_left uuid not null references public.submissions(id) on delete cascade,
 pair_right uuid not null references public.submissions(id) on delete cascade,
 score numeric not null check(score>=0 and score<=100),
 matched_excerpt text not null default '',
 algorithm text not null default 'token-shingle-v1',
 created_at timestamptz not null default now(),
 check(pair_left<>pair_right)
);

alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.assignments enable row level security;
alter table public.submissions enable row level security;
alter table public.similarity_reports enable row level security;

create policy "profile insert own" on public.profiles for insert to authenticated with check(user_id=auth.uid());
create policy "profile own or admin" on public.profiles for select to authenticated using(user_id=auth.uid() or public.is_peer_admin());
create policy "profile update own" on public.profiles for update to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());

create policy "groups admin create" on public.groups for insert to authenticated with check(public.is_peer_admin() and created_by=auth.uid());
create policy "groups admin modify" on public.groups for all to authenticated using(public.is_peer_admin()) with check(public.is_peer_admin());
create policy "groups members or admin view" on public.groups for select to authenticated using(public.is_peer_admin() or exists(select 1 from public.group_members m where m.group_id=groups.id and m.user_id=auth.uid()));

create policy "membership admin manage" on public.group_members for all to authenticated using(public.is_peer_admin()) with check(public.is_peer_admin());
create policy "membership self or admin view" on public.group_members for select to authenticated using(user_id=auth.uid() or public.is_peer_admin());

create policy "assignment admin manage" on public.assignments for all to authenticated using(public.is_peer_admin()) with check(public.is_peer_admin());
create policy "assignments group member view" on public.assignments for select to authenticated using(public.is_peer_admin() or exists(select 1 from public.group_members m where m.group_id=assignments.group_id and m.user_id=auth.uid()));

create policy "submission own insert" on public.submissions for insert to authenticated with check(user_id=auth.uid() and exists(select 1 from public.assignments a join public.group_members m on m.group_id=a.group_id where a.id=submissions.assignment_id and m.user_id=auth.uid()));
create policy "submissions own or admin view" on public.submissions for select to authenticated using(user_id=auth.uid() or public.is_peer_admin());
create policy "submission own update" on public.submissions for update to authenticated using(user_id=auth.uid() or public.is_peer_admin()) with check(user_id=auth.uid() or public.is_peer_admin());
create policy "submission admin delete" on public.submissions for delete to authenticated using(public.is_peer_admin());

create policy "reports admin manage" on public.similarity_reports for all to authenticated using(public.is_peer_admin()) with check(public.is_peer_admin());
create policy "reports admin only" on public.similarity_reports for select to authenticated using(public.is_peer_admin());

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('peer-submissions','peer-submissions',false,15728640,array['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','text/plain'])
on conflict(id) do nothing;
create policy "student upload into own folder" on storage.objects for insert to authenticated with check(bucket_id='peer-submissions' and (storage.foldername(name))[1]=auth.uid()::text);
create policy "student read own stored work" on storage.objects for select to authenticated using(bucket_id='peer-submissions' and ((storage.foldername(name))[1]=auth.uid()::text or public.is_peer_admin()));
create policy "student delete own stored work" on storage.objects for delete to authenticated using(bucket_id='peer-submissions' and ((storage.foldername(name))[1]=auth.uid()::text or public.is_peer_admin()));

-- Invite-code membership function: caller can join only matching code; does not expose other group records.
create or replace function public.join_peer_group_by_code(p_code text)
returns uuid language plpgsql security definer set search_path=public
as $$
declare v_group_id uuid;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 select id into v_group_id from public.groups where upper(join_code)=upper(trim(p_code));
 if v_group_id is null then raise exception 'Invalid group code'; end if;
 insert into public.group_members(group_id,user_id) values(v_group_id,auth.uid()) on conflict(group_id,user_id) do nothing;
 return v_group_id;
end;
$$;
revoke all on function public.join_peer_group_by_code(text) from public,anon;
grant execute on function public.join_peer_group_by_code(text) to authenticated;
