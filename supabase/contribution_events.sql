-- Apply after student_profiles.sql. Points are awarded only by the API role.
-- A completed activity inserts one row per credited student. Rows are not updated.
begin;
create table if not exists loopswap.contribution_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id text not null references loopswap.workspaces(id),
  user_id uuid not null,
  activity_type text not null check (activity_type in ('skill_exchange','quick_help')),
  source_id uuid not null,
  points integer not null check (points > 0 and points <= 100),
  label text not null check (char_length(label) between 1 and 80),
  created_at timestamptz not null default now(),
  foreign key (workspace_id, user_id) references loopswap.profiles(workspace_id, user_id),
  unique (workspace_id, activity_type, source_id, user_id)
);
create index if not exists contribution_events_board
  on loopswap.contribution_events(workspace_id, created_at desc);
alter table loopswap.contribution_events enable row level security;
revoke all on loopswap.contribution_events from public, anon, authenticated;
drop policy if exists api_access on loopswap.contribution_events;
create policy api_access on loopswap.contribution_events for all to loopswap_api using (true) with check (true);
grant select, insert, delete on loopswap.contribution_events to loopswap_api;
commit;
