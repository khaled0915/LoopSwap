-- Apply after skill_exchange.sql. Quick Help stays in the private loopswap schema.
begin;

create table if not exists loopswap.quick_help_requests (
  workspace_id text not null,
  id uuid not null,
  requester_id uuid not null,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  description text not null check (char_length(btrim(description)) between 1 and 1500),
  topic text not null check (char_length(btrim(topic)) between 1 and 48),
  course_code text check (char_length(btrim(course_code)) between 1 and 24),
  urgency text not null check (urgency in ('normal', 'urgent')),
  duration_mins integer not null check (duration_mins in (10, 15, 20)),
  meeting_mode text not null check (meeting_mode in ('online', 'campus')),
  available_from timestamptz not null,
  available_until timestamptz not null,
  created_at timestamptz not null default now(),
  check (available_until - available_from >= make_interval(mins => duration_mins)),
  primary key (workspace_id, id),
  unique (workspace_id, id, requester_id),
  foreign key (workspace_id, requester_id) references loopswap.profiles(workspace_id, user_id)
);

create table if not exists loopswap.quick_help_capabilities (
  workspace_id text not null,
  helper_id uuid not null,
  topic text not null check (char_length(btrim(topic)) between 1 and 48),
  course_code text check (char_length(btrim(course_code)) between 1 and 24),
  meeting_mode text not null check (meeting_mode in ('online', 'campus')),
  available_from timestamptz not null,
  available_until timestamptz not null check (available_until > available_from),
  primary key (workspace_id, helper_id, topic, meeting_mode),
  foreign key (workspace_id, helper_id) references loopswap.profiles(workspace_id, user_id)
);

create table if not exists loopswap.quick_help_claims (
  workspace_id text not null,
  help_request_id uuid not null,
  requester_id uuid not null,
  id uuid not null default gen_random_uuid(),
  helper_id uuid not null check (helper_id <> requester_id),
  status text not null check (status in ('pending', 'accepted', 'declined')),
  claimed_at timestamptz not null default now(),
  primary key (workspace_id, id),
  unique (workspace_id, help_request_id, id),
  foreign key (workspace_id, help_request_id, requester_id)
    references loopswap.quick_help_requests(workspace_id, id, requester_id),
  foreign key (workspace_id, helper_id) references loopswap.profiles(workspace_id, user_id)
);

create unique index if not exists quick_help_one_active_claim
  on loopswap.quick_help_claims(workspace_id, help_request_id) where status in ('pending', 'accepted');

create table if not exists loopswap.quick_help_events (
  workspace_id text not null,
  id uuid not null default gen_random_uuid(),
  help_request_id uuid not null,
  actor_id uuid not null,
  claim_id uuid,
  event_type text not null check (event_type in ('created', 'claimed', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  check ((event_type = 'created') = (claim_id is null)),
  primary key (workspace_id, id),
  foreign key (workspace_id, help_request_id) references loopswap.quick_help_requests(workspace_id, id),
  foreign key (workspace_id, actor_id) references loopswap.profiles(workspace_id, user_id),
  foreign key (workspace_id, help_request_id, claim_id)
    references loopswap.quick_help_claims(workspace_id, help_request_id, id)
);

create index if not exists quick_help_request_events
  on loopswap.quick_help_events(workspace_id, help_request_id, created_at);

do $$ declare table_name text; begin
  foreach table_name in array array['quick_help_requests', 'quick_help_capabilities', 'quick_help_claims', 'quick_help_events'] loop
    execute format('alter table loopswap.%I enable row level security', table_name);
    execute format('revoke all on loopswap.%I from public, anon, authenticated', table_name);
    execute format('drop policy if exists api_access on loopswap.%I', table_name);
    execute format('create policy api_access on loopswap.%I for all to loopswap_api using (true) with check (true)', table_name);
  end loop;
end $$;

grant select, insert on loopswap.quick_help_requests, loopswap.quick_help_capabilities,
  loopswap.quick_help_claims, loopswap.quick_help_events to loopswap_api;
-- SELECT FOR UPDATE on the request needs UPDATE privilege on at least one column.
grant update (available_until) on loopswap.quick_help_requests to loopswap_api;
grant update (course_code, available_from, available_until) on loopswap.quick_help_capabilities to loopswap_api;
grant update (status) on loopswap.quick_help_claims to loopswap_api;
commit;
