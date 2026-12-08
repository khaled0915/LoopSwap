-- Quick Help notification feed. Unlike the attention items (which are recomputed from
-- current state), notifications are a persistent record of what happened: a helper was
-- invited, an invitation was accepted or declined.
--
-- Invitation notifications are written when the batch is sent but carry deliver_after
-- matching the invitation's activate_after window, so a queued helper is only told when
-- their turn actually starts. When a decline re-chains the queue windows earlier, the
-- undelivered rows mirror the new activation times. When a queue closes (confirmation
-- or cancellation), undelivered invitation notifications are deleted — delivered ones
-- stay as honest history. Reads never write; delivery is pure timestamp derivation.
--
-- Kinds: invitation (to the helper), accepted + declined (to the requester). Queue
-- exhaustion is deliberately not a notification kind: it has no natural write moment
-- (windows lapse without any write), and the attention list already covers it.
--
-- Apply after quick_help_invitations.sql. Additive and rerunnable.
begin;

create table if not exists loopswap.quick_help_notifications (
  workspace_id text not null,
  id uuid not null default gen_random_uuid(),
  user_id uuid not null,
  help_request_id uuid not null,
  invitation_id uuid,
  kind text not null check (kind in ('invitation', 'accepted', 'declined')),
  title text not null check (length(title) between 1 and 120),
  body text not null check (length(body) between 1 and 280),
  deliver_after timestamptz not null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  primary key (workspace_id, id),
  foreign key (workspace_id, user_id) references loopswap.profiles(workspace_id, user_id),
  foreign key (workspace_id, invitation_id) references loopswap.quick_help_invitations(workspace_id, id)
);

create index if not exists quick_help_notifications_feed
  on loopswap.quick_help_notifications(workspace_id, user_id, deliver_after);

alter table loopswap.quick_help_notifications enable row level security;
revoke all on loopswap.quick_help_notifications from public, anon, authenticated;
drop policy if exists api_access on loopswap.quick_help_notifications;
create policy api_access on loopswap.quick_help_notifications for all to loopswap_api using (true) with check (true);

grant select, insert, delete on loopswap.quick_help_notifications to loopswap_api;
grant update (read_at, deliver_after) on loopswap.quick_help_notifications to loopswap_api;

commit;
