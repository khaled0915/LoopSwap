-- Targeted Quick Help invitations as a sequential queue. The requester picks matched
-- helpers in priority order; only one invitation is active at a time and the next is
-- forwarded automatically when the active one is declined or runs out of time.
--
-- Each row carries its own response window: activate_after is when the helper starts
-- seeing the invitation, respond_by is their deadline. Windows are precomputed when a
-- batch is sent and re-chained when a decline frees the queue early, so the queue state
-- is derived from plain timestamps and never needs a background job. Stored status is
-- 'pending' for every unanswered row; the visible state (queued / waiting / expired) is
-- derived from the window at read time.
--
-- Apply after quick_help_compensation.sql. If the simultaneous-invitation version of
-- this table exists (it was never deployed), drop it once before applying.
begin;

create table if not exists loopswap.quick_help_invitations (
  workspace_id text not null,
  id uuid not null default gen_random_uuid(),
  help_request_id uuid not null,
  requester_id uuid not null,
  helper_id uuid not null check (helper_id <> requester_id),
  position integer not null check (position >= 1),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'expired', 'cancelled')),
  response_mins integer not null check (response_mins in (15, 30, 60)),
  activate_after timestamptz not null,
  respond_by timestamptz not null,
  sent_at timestamptz not null default now(),
  responded_at timestamptz,
  primary key (workspace_id, id),
  unique (workspace_id, help_request_id, helper_id),
  foreign key (workspace_id, help_request_id, requester_id)
    references loopswap.quick_help_requests(workspace_id, id, requester_id),
  foreign key (workspace_id, helper_id) references loopswap.profiles(workspace_id, user_id)
);

create index if not exists quick_help_invitations_helper
  on loopswap.quick_help_invitations(workspace_id, helper_id) where status = 'pending';
create index if not exists quick_help_invitations_request
  on loopswap.quick_help_invitations(workspace_id, help_request_id, position) where status = 'pending';

alter table loopswap.quick_help_invitations enable row level security;
revoke all on loopswap.quick_help_invitations from public, anon, authenticated;
drop policy if exists api_access on loopswap.quick_help_invitations;
create policy api_access on loopswap.quick_help_invitations for all to loopswap_api using (true) with check (true);

grant select, insert on loopswap.quick_help_invitations to loopswap_api;
grant update (status, responded_at, activate_after, respond_by, position, response_mins, sent_at)
  on loopswap.quick_help_invitations to loopswap_api;

commit;
