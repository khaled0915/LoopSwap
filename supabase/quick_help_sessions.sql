-- Apply after quick_help.sql. Existing accepted claims get a session they can schedule.
begin;

create table if not exists loopswap.quick_help_sessions (
  workspace_id text not null,
  help_request_id uuid not null,
  claim_id uuid not null,
  status text not null default 'awaiting_meetup'
    check (status in ('awaiting_meetup', 'scheduled', 'in_progress', 'help_provided', 'resolved')),
  meetup jsonb,
  check (status = 'awaiting_meetup' or meetup is not null),
  primary key (workspace_id, help_request_id, claim_id),
  foreign key (workspace_id, help_request_id, claim_id)
    references loopswap.quick_help_claims(workspace_id, help_request_id, id)
);

insert into loopswap.quick_help_sessions(workspace_id, help_request_id, claim_id)
  select workspace_id, help_request_id, id from loopswap.quick_help_claims where status='accepted'
  on conflict do nothing;

create table if not exists loopswap.quick_help_messages (
  workspace_id text not null,
  help_request_id uuid not null,
  claim_id uuid not null,
  id uuid not null default gen_random_uuid(),
  sender_id uuid not null,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  sent_at timestamptz not null default now(),
  primary key (workspace_id, help_request_id, claim_id, id),
  foreign key (workspace_id, help_request_id, claim_id)
    references loopswap.quick_help_sessions(workspace_id, help_request_id, claim_id),
  foreign key (workspace_id, sender_id) references loopswap.profiles(workspace_id, user_id)
);

create index if not exists quick_help_available_helpers
  on loopswap.quick_help_capabilities(workspace_id, topic, meeting_mode, available_until);

alter table loopswap.quick_help_events drop constraint if exists quick_help_events_event_type_check;
alter table loopswap.quick_help_events add constraint quick_help_events_event_type_check
  check (event_type in ('created', 'claimed', 'accepted', 'declined', 'meetup_proposed', 'scheduled',
    'started', 'help_provided', 'needs_more_help', 'resolved', 'relayed', 'cancelled'));

do $$ declare table_name text; begin
  foreach table_name in array array['quick_help_sessions', 'quick_help_messages'] loop
    execute format('alter table loopswap.%I enable row level security', table_name);
    execute format('revoke all on loopswap.%I from public, anon, authenticated', table_name);
    execute format('drop policy if exists api_access on loopswap.%I', table_name);
    execute format('create policy api_access on loopswap.%I for all to loopswap_api using (true) with check (true)', table_name);
  end loop;
end $$;

grant select, insert on loopswap.quick_help_sessions, loopswap.quick_help_messages to loopswap_api;
grant update (status, meetup) on loopswap.quick_help_sessions to loopswap_api;
commit;
