-- Free/Paid Quick Help: compensation preferences, fee agreements, AI analysis cache.
-- Additive and rerunnable. Apply after quick_help.sql, quick_help_sessions.sql, quick_help_relay.sql.
-- Integer BDT amounts only; no payment processing of any kind.
begin;
alter table loopswap.quick_help_requests
  add column if not exists compensation text not null default 'free'
    check (compensation in ('free','paid','either')),
  add column if not exists max_budget_bdt integer
    check (max_budget_bdt between 1 and 100000),
  add column if not exists ai_analysis jsonb;
alter table loopswap.quick_help_capabilities
  add column if not exists help_mode text not null default 'volunteer'
    check (help_mode in ('volunteer','paid','both')),
  add column if not exists default_rate_bdt integer
    check (default_rate_bdt between 1 and 100000);
alter table loopswap.quick_help_claims
  add column if not exists proposed_fee_bdt integer
    check (proposed_fee_bdt between 1 and 100000),
  add column if not exists agreed_fee_bdt integer
    check (agreed_fee_bdt between 1 and 100000),
  add column if not exists fee_agreed_at timestamptz,
  add column if not exists fee_revision_bdt integer
    check (fee_revision_bdt between 1 and 100000),
  add column if not exists fee_revision_by uuid;
grant insert (compensation, max_budget_bdt) on loopswap.quick_help_requests to loopswap_api;
grant update (ai_analysis) on loopswap.quick_help_requests to loopswap_api;
grant insert (help_mode, default_rate_bdt) on loopswap.quick_help_capabilities to loopswap_api;
grant update (help_mode, default_rate_bdt) on loopswap.quick_help_capabilities to loopswap_api;
alter table loopswap.quick_help_events drop constraint if exists quick_help_events_handoff_note_check;
alter table loopswap.quick_help_events add constraint quick_help_events_handoff_note_check check (
  (event_type in ('relayed','fee_revision_proposed','fee_revision_confirmed','fee_revision_declined')
    and handoff_note is not null and char_length(btrim(handoff_note)) between 1 and 600)
  or (event_type not in ('relayed','fee_revision_proposed','fee_revision_confirmed','fee_revision_declined')
    and handoff_note is null));
alter table loopswap.quick_help_events drop constraint if exists quick_help_events_event_type_check;
alter table loopswap.quick_help_events add constraint quick_help_events_event_type_check
  check (event_type in ('created', 'claimed', 'accepted', 'declined', 'meetup_proposed', 'scheduled',
    'started', 'help_provided', 'needs_more_help', 'resolved', 'relayed', 'cancelled',
    'fee_revision_proposed', 'fee_revision_confirmed', 'fee_revision_declined'));
grant insert (proposed_fee_bdt) on loopswap.quick_help_claims to loopswap_api;
grant update (agreed_fee_bdt, fee_agreed_at, fee_revision_bdt, fee_revision_by, proposed_fee_bdt) on loopswap.quick_help_claims to loopswap_api;
commit;
