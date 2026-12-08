-- Stage B: targeted invitations. A requester picks matched helpers; each invitation
-- carries the queue position and response window for automatic forwarding (stage D).
-- Additive, rerunnable. Nothing references this table until the server ships.
begin;

create table if not exists loopswap.quick_help_invitations (
  workspace_id text not null,
  id uuid not null default gen_random_uuid(),
  help_request_id uuid not null,
  requester_id uuid not null,
  helper_id uuid not null check (helper_id <> requester_id),
  position integer not null,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'expired', 'cancelled')),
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

grant select, insert on loopswap.quick_help_invitations to loopswap_api;
grant update (status, responded_at) on loopswap.quick_help_invitations to loopswap_api;

commit;
