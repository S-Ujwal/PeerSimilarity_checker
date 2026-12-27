-- Already applied in the Supabase project. Allows authenticated students to join a group by matching its invite code.
create or replace function public.join_peer_group_by_code(p_code text)
returns uuid language plpgsql security definer set search_path = public
as $$
declare v_group_id uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select id into v_group_id from public.groups where upper(join_code)=upper(trim(p_code));
  if v_group_id is null then raise exception 'Invalid group code'; end if;
  insert into public.group_members(group_id,user_id) values(v_group_id,auth.uid())
  on conflict(group_id,user_id) do nothing;
  return v_group_id;
end;
$$;
revoke all on function public.join_peer_group_by_code(text) from public, anon;
grant execute on function public.join_peer_group_by_code(text) to authenticated;