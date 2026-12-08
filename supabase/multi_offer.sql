-- Multi-offer swap posts: one post may list several teachable skills.
-- Additive and rerunnable. offer_skills is null for single-offer posts;
-- offer_skill remains the primary (and, once a ring forms, the pinned) skill.
alter table loopswap.intents add column if not exists offer_skills text[];
