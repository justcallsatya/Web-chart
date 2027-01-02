-- Run this in Supabase SQL Editor for a fresh project.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null check (char_length(username) between 1 and 32),
  avatar_url text,
  updated_at timestamptz default now()
);
create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 50),
  code text not null unique,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz default now()
);
create table if not exists public.room_members (
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz default now(),
  primary key(room_id,user_id)
);
create table if not exists public.messages (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz default now()
);
create table if not exists public.user_room_history (
  user_id uuid not null references auth.users(id) on delete cascade,
  room_id uuid not null references public.rooms(id) on delete cascade,
  last_seen timestamptz default now(),
  primary key(user_id,room_id)
);

alter table public.profiles enable row level security;
alter table public.rooms enable row level security;
alter table public.room_members enable row level security;
alter table public.messages enable row level security;
alter table public.user_room_history enable row level security;

drop policy if exists "profile read authenticated" on public.profiles;
create policy "profile read authenticated" on public.profiles for select to authenticated using (true);
drop policy if exists "profile insert own" on public.profiles;
create policy "profile insert own" on public.profiles for insert to authenticated with check (id=auth.uid());
drop policy if exists "profile update own" on public.profiles;
create policy "profile update own" on public.profiles for update to authenticated using (id=auth.uid()) with check (id=auth.uid());

drop policy if exists "members can read rooms" on public.rooms;
create policy "members can read rooms" on public.rooms for select to authenticated using (exists(select 1 from public.room_members m where m.room_id=id and m.user_id=auth.uid()));
drop policy if exists "members can read memberships" on public.room_members;
create policy "members can read memberships" on public.room_members for select to authenticated using (user_id=auth.uid());
drop policy if exists "room members read messages" on public.messages;
create policy "room members read messages" on public.messages for select to authenticated using (exists(select 1 from public.room_members m where m.room_id=messages.room_id and m.user_id=auth.uid()));
drop policy if exists "room members send messages" on public.messages;
create policy "room members send messages" on public.messages for insert to authenticated with check (user_id=auth.uid() and exists(select 1 from public.room_members m where m.room_id=messages.room_id and m.user_id=auth.uid()));
drop policy if exists "history read own" on public.user_room_history;
create policy "history read own" on public.user_room_history for select to authenticated using (user_id=auth.uid());
drop policy if exists "history insert own" on public.user_room_history;
create policy "history insert own" on public.user_room_history for insert to authenticated with check (user_id=auth.uid() and exists(select 1 from public.room_members m where m.room_id=room_id and m.user_id=auth.uid()));
drop policy if exists "history update own" on public.user_room_history;
create policy "history update own" on public.user_room_history for update to authenticated using (user_id=auth.uid()) with check (user_id=auth.uid());
drop policy if exists "history delete own" on public.user_room_history;
create policy "history delete own" on public.user_room_history for delete to authenticated using (user_id=auth.uid());

create or replace function public.create_room(p_name text)
returns public.rooms language plpgsql security definer set search_path=public as $$
declare r public.rooms; c text;
begin
  if auth.uid() is null then raise exception 'Please log in first'; end if;
  if char_length(trim(p_name)) not between 1 and 50 then raise exception 'Room name must be 1 to 50 characters'; end if;
  loop
    c := upper(substr(encode(gen_random_bytes(6),'hex'),1,8));
    exit when not exists(select 1 from public.rooms where code=c);
  end loop;
  insert into public.rooms(name,code,created_by) values(trim(p_name),c,auth.uid()) returning * into r;
  insert into public.room_members(room_id,user_id) values(r.id,auth.uid());
  insert into public.user_room_history(user_id,room_id) values(auth.uid(),r.id);
  return r;
end; $$;

create or replace function public.join_room(p_code text)
returns public.rooms language plpgsql security definer set search_path=public as $$
declare r public.rooms;
begin
  if auth.uid() is null then raise exception 'Please log in first'; end if;
  select * into r from public.rooms where code=upper(trim(p_code));
  if not found then raise exception 'Room code not found'; end if;
  insert into public.room_members(room_id,user_id) values(r.id,auth.uid()) on conflict do nothing;
  insert into public.user_room_history(user_id,room_id) values(auth.uid(),r.id)
    on conflict(user_id,room_id) do update set last_seen=now();
  return r;
end; $$;

grant execute on function public.create_room(text) to authenticated;
grant execute on function public.join_room(text) to authenticated;

-- Enable realtime for new chat messages.
do $$ begin
  alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null;
when undefined_object then null;
end $$;

-- Create a public avatar bucket and policies.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('avatars','avatars',true,3145728,array['image/jpeg','image/png','image/webp','image/gif'])
on conflict(id) do nothing;
drop policy if exists "avatar upload own folder" on storage.objects;
create policy "avatar upload own folder" on storage.objects for insert to authenticated
with check (bucket_id='avatars' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "avatar update own folder" on storage.objects;
create policy "avatar update own folder" on storage.objects for update to authenticated
using (bucket_id='avatars' and (storage.foldername(name))[1]=auth.uid()::text)
with check (bucket_id='avatars' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "avatar public read" on storage.objects;
create policy "avatar public read" on storage.objects for select to public using (bucket_id='avatars');
