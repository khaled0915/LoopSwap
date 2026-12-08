-- LoopSwap AI Copilot: per-student conversation history.
-- One table serves three purposes: conversation continuity, rate limiting (count of
-- user messages per day) and honest storage — what the student sees is exactly what
-- is stored, nothing more. refs/draft are the structured payload rendered as links
-- and draft cards. Browser roles hold nothing; all access through the API role.
-- Additive and rerunnable.
begin;

create table if not exists loopswap.assistant_messages (
  workspace_id text not null,
  id uuid not null default gen_random_uuid(),
  user_id uuid not null,
  role text not null check (role in ('user','assistant')),
  body text not null check (char_length(body) between 1 and 4000),
  refs jsonb not null default '[]'::jsonb,
  draft jsonb,
  created_at timestamptz not null default now(),
  primary key (workspace_id,id),
  foreign key (workspace_id,user_id) references loopswap.profiles(workspace_id,user_id)
);

alter table loopswap.assistant_messages enable row level security;
revoke all on loopswap.assistant_messages from public, anon, authenticated;
drop policy if exists api_access on loopswap.assistant_messages;
create policy api_access on loopswap.assistant_messages for all to loopswap_api using (true) with check (true);

grant select, insert on loopswap.assistant_messages to loopswap_api;

commit;
