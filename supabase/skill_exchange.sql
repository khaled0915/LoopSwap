-- Apply after schema.sql. Keep this schema unexposed in the Supabase Data API.
-- A database administrator sets a password and LOGIN for loopswap_api separately.
begin;

create schema if not exists loopswap;
revoke all on schema loopswap from public, anon, authenticated;
do $$ begin
  if not exists (select from pg_roles where rolname = 'loopswap_api') then
    create role loopswap_api nologin;
  end if;
end $$;

create table if not exists loopswap.workspaces (
  id text primary key check (id in ('campus','showcase'))
);
insert into loopswap.workspaces(id) values ('campus'), ('showcase') on conflict do nothing;

create table if not exists loopswap.profiles (
  user_id uuid primary key references auth.users(id),
  workspace_id text not null references loopswap.workspaces(id),
  display_name text not null check (char_length(display_name) between 2 and 40),
  unique(workspace_id,user_id)
);

create table if not exists loopswap.intents (
  workspace_id text not null,
  id uuid not null,
  user_id uuid not null,
  offer_skill text not null check (char_length(offer_skill) between 1 and 48),
  need_skill text not null check (char_length(need_skill) between 1 and 48 and need_skill <> offer_skill),
  course_code text,
  slot text not null check (char_length(slot) between 1 and 64),
  campus_spot text not null,
  duration_mins int not null check (duration_mins in (20,30,45)),
  kind text not null check (kind in ('Micro-Help','Project Partner')),
  status text not null check (status in ('open','in_ring','completed','withdrawn')),
  created_at timestamptz not null default now(),
  primary key(workspace_id,id),
  unique(workspace_id,id,user_id),
  foreign key(workspace_id,user_id) references loopswap.profiles(workspace_id,user_id)
);

create table if not exists loopswap.rings (
  workspace_id text not null references loopswap.workspaces(id),
  id uuid not null,
  status text not null check (status in ('proposed','locked','completed','cancelled')),
  meetup jsonb,
  created_at timestamptz not null default now(),
  primary key(workspace_id,id)
);

create table if not exists loopswap.members (
  workspace_id text not null,
  ring_id uuid not null,
  user_id uuid not null,
  intent_id uuid not null,
  position int not null check (position between 0 and 3),
  active boolean not null,
  accepted boolean not null,
  completed boolean not null check (not completed or accepted),
  primary key(workspace_id,ring_id,user_id),
  unique(workspace_id,ring_id,position),
  foreign key(workspace_id,ring_id) references loopswap.rings(workspace_id,id) on delete cascade,
  foreign key(workspace_id,intent_id,user_id) references loopswap.intents(workspace_id,id,user_id)
);
create unique index if not exists one_active_ring_per_student on loopswap.members(workspace_id,user_id) where active;
create index if not exists member_history on loopswap.members(workspace_id,user_id,ring_id);
create index if not exists market_intents on loopswap.intents(workspace_id,status,created_at);

create table if not exists loopswap.messages (
  workspace_id text not null,
  ring_id uuid not null,
  id uuid not null,
  user_id uuid not null,
  body text not null check (char_length(body) between 1 and 1000),
  sent_at timestamptz not null default now(),
  primary key(workspace_id,ring_id,id),
  foreign key(workspace_id,ring_id,user_id) references loopswap.members(workspace_id,ring_id,user_id) on delete cascade
);
create index if not exists ring_messages on loopswap.messages(workspace_id,ring_id,sent_at,id);

create table if not exists loopswap.requests (
  user_id uuid not null references auth.users(id),
  request_id uuid not null,
  fingerprint text not null,
  primary key(user_id,request_id)
);

alter table loopswap.workspaces enable row level security;
alter table loopswap.profiles enable row level security;
alter table loopswap.intents enable row level security;
alter table loopswap.rings enable row level security;
alter table loopswap.members enable row level security;
alter table loopswap.messages enable row level security;
alter table loopswap.requests enable row level security;

revoke all on all tables in schema loopswap from public, anon, authenticated;
grant usage on schema loopswap to loopswap_api;
grant select, update on loopswap.workspaces to loopswap_api; -- SELECT FOR UPDATE
grant select, insert on loopswap.profiles, loopswap.requests, loopswap.messages to loopswap_api;
grant select, insert, update, delete on loopswap.intents, loopswap.rings, loopswap.members to loopswap_api;

do $$ declare table_name text; begin
  foreach table_name in array array['workspaces','profiles','intents','rings','members','messages','requests'] loop
    execute format('drop policy if exists api_access on loopswap.%I', table_name);
    execute format('create policy api_access on loopswap.%I for all to loopswap_api using (true) with check (true)', table_name);
  end loop;
end $$;
commit;
