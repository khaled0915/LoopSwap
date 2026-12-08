-- Helper availability depth: expertise description and pause control. Additive, rerunnable.
alter table loopswap.quick_help_capabilities add column if not exists description text;
alter table loopswap.quick_help_capabilities add column if not exists paused boolean not null default false;
