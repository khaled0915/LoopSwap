-- Apply after quick_help_sessions.sql. Relay retains the previous assignment and its chat.
begin;

alter table loopswap.quick_help_requests add column if not exists cancelled_at timestamptz;
grant update (cancelled_at) on loopswap.quick_help_requests to loopswap_api;

alter table loopswap.quick_help_claims drop constraint if exists quick_help_claims_status_check;
alter table loopswap.quick_help_claims add constraint quick_help_claims_status_check
  check (status in ('pending', 'accepted', 'declined', 'relayed', 'cancelled'));

create index if not exists quick_help_previous_relays
  on loopswap.quick_help_claims(workspace_id, help_request_id, helper_id) where status='relayed';

alter table loopswap.quick_help_sessions drop constraint if exists quick_help_sessions_status_check;
alter table loopswap.quick_help_sessions add constraint quick_help_sessions_status_check
  check (status in ('awaiting_meetup', 'scheduled', 'in_progress', 'help_provided', 'resolved', 'relayed', 'cancelled'));
alter table loopswap.quick_help_sessions drop constraint if exists quick_help_sessions_check;
alter table loopswap.quick_help_sessions add constraint quick_help_sessions_check
  check (status in ('awaiting_meetup', 'relayed', 'cancelled') or meetup is not null);

alter table loopswap.quick_help_events add column if not exists handoff_note text;
alter table loopswap.quick_help_events drop constraint if exists quick_help_events_event_type_check;
alter table loopswap.quick_help_events add constraint quick_help_events_event_type_check
  check (event_type in ('created', 'claimed', 'accepted', 'declined', 'meetup_proposed', 'scheduled',
    'started', 'help_provided', 'needs_more_help', 'resolved', 'relayed', 'cancelled'));
alter table loopswap.quick_help_events drop constraint if exists quick_help_events_check;
alter table loopswap.quick_help_events add constraint quick_help_events_check check (
  (event_type in ('created','cancelled') or claim_id is not null) and
  (event_type <> 'created' or claim_id is null)
);
alter table loopswap.quick_help_events drop constraint if exists quick_help_events_handoff_note_check;
alter table loopswap.quick_help_events add constraint quick_help_events_handoff_note_check check (
  (event_type='relayed' and handoff_note is not null and char_length(btrim(handoff_note)) between 1 and 600)
  or (event_type<>'relayed' and handoff_note is null)
);
commit;
