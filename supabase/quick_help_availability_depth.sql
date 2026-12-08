-- Helper availability depth: expertise description and pause control. Additive, rerunnable.
alter table loopswap.quick_help_capabilities add column if not exists description text;
alter table loopswap.quick_help_capabilities add column if not exists paused boolean not null default false;

-- the setAvailability upsert updates these columns on conflict; the restricted role needs update rights
grant update on loopswap.quick_help_capabilities to loopswap_api;
