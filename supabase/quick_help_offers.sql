-- Open community help: the fallback route when no suitable registered helper is available.
--
-- A request becomes community-visible by pure derivation (no stored flag): open, no active
-- claim, no live invitation queue, and no invitable registered candidates. Because declined
-- helpers drop out of the candidate set, a fully declined or expired queue falls back to
-- public automatically; cancelled/expired-but-reinvitable candidates keep it private.
--
-- Community students submit OFFERS (volunteer, or paid with a proposed fee) — a separate
-- workflow from registered-helper invitations. One offer per student per request. Accepting
-- an offer creates the accepted claim and session in one transaction, cancels the other
-- pending offers, and closes any invitations. Rejected offers stay as honest history and
-- cannot be resubmitted.
--
-- Also widens the notification kind check with 'offer' (to the requester when an offer
-- arrives) and 'offer_accepted' (to the student whose offer is accepted).
--
-- Apply after quick_help_notifications.sql. Additive and rerunnable.
begin;

create table if not exists loopswap.quick_help_offers (
  workspace_id text not null,
  help_request_id uuid not null,
  student_id uuid not null,
  id uuid not null default gen_random_uuid(),
  proposed_fee_bdt integer check (proposed_fee_bdt is null or proposed_fee_bdt between 1 and 100000),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected', 'cancelled')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  primary key (workspace_id, help_request_id, student_id),
  unique (workspace_id, id),
  foreign key (workspace_id, help_request_id) references loopswap.quick_help_requests(workspace_id, id),
  foreign key (workspace_id, student_id) references loopswap.profiles(workspace_id, user_id)
);

alter table loopswap.quick_help_offers enable row level security;
revoke all on loopswap.quick_help_offers from public, anon, authenticated;
drop policy if exists api_access on loopswap.quick_help_offers;
create policy api_access on loopswap.quick_help_offers for all to loopswap_api using (true) with check (true);

grant select, insert on loopswap.quick_help_offers to loopswap_api;
grant update (status, responded_at) on loopswap.quick_help_offers to loopswap_api;

alter table loopswap.quick_help_notifications drop constraint if exists quick_help_notifications_kind_check;
alter table loopswap.quick_help_notifications
  add constraint quick_help_notifications_kind_check check (kind in ('invitation', 'accepted', 'declined', 'offer', 'offer_accepted'));

commit;
