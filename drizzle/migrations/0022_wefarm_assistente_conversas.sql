create table public.assistant_threads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  profile text not null check (profile in ('produtor','rtv','gerente','revenda','logistica')),
  title text not null check (char_length(title) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index assistant_threads_user_idx on public.assistant_threads (user_id, profile, updated_at desc);
grant select, insert, update, delete on public.assistant_threads to authenticated;
grant all on public.assistant_threads to service_role;
alter table public.assistant_threads enable row level security;
create policy "Owner reads assistant threads" on public.assistant_threads for select to authenticated
  using (user_id = (select auth.uid()));
create policy "Owner creates assistant threads" on public.assistant_threads for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "Owner updates assistant threads" on public.assistant_threads for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Owner deletes assistant threads" on public.assistant_threads for delete to authenticated
  using (user_id = (select auth.uid()));

create table public.assistant_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.assistant_threads(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  role text not null check (role in ('user','assistant')),
  parts jsonb not null check (jsonb_typeof(parts) = 'array'),
  created_at timestamptz not null default now()
);
create index assistant_messages_thread_idx on public.assistant_messages (thread_id, created_at);
create index assistant_messages_user_idx on public.assistant_messages (user_id);
grant select, insert, update on public.assistant_messages to authenticated;
grant all on public.assistant_messages to service_role;
alter table public.assistant_messages enable row level security;
create policy "Owner reads assistant messages" on public.assistant_messages for select to authenticated
  using (user_id = (select auth.uid()));
create policy "Owner adds assistant messages" on public.assistant_messages for insert to authenticated
  with check (user_id = (select auth.uid())
    and thread_id in (select id from public.assistant_threads where user_id = (select auth.uid())));
create policy "Owner updates assistant messages" on public.assistant_messages for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));