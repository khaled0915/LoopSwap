-- Apply after contribution_events.sql. Community Board stays in the private loopswap schema.
-- Posts and replies are hidden with deleted_at, so reports keep the content they refer to.
begin;

create table if not exists loopswap.community_posts (
  workspace_id text not null,
  id uuid not null,
  author_id uuid not null,
  post_type text not null check (post_type in ('question', 'discussion')),
  title text not null check (char_length(btrim(title)) between 5 and 80),
  description text not null check (char_length(btrim(description)) between 10 and 1500),
  category text not null check (char_length(btrim(category)) between 1 and 32),
  course_code text check (char_length(btrim(course_code)) between 1 and 24),
  accepted_reply_id uuid,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  closed_at timestamptz,
  deleted_at timestamptz,
  check (accepted_reply_id is null or (post_type = 'question' and closed_at is not null)),
  primary key (workspace_id, id),
  foreign key (workspace_id, author_id) references loopswap.profiles(workspace_id, user_id)
);

create table if not exists loopswap.community_replies (
  workspace_id text not null,
  post_id uuid not null,
  id uuid not null,
  author_id uuid not null,
  body text not null check (char_length(btrim(body)) between 2 and 1000),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (workspace_id, id),
  unique (workspace_id, post_id, id),
  foreign key (workspace_id, post_id) references loopswap.community_posts(workspace_id, id),
  foreign key (workspace_id, author_id) references loopswap.profiles(workspace_id, user_id)
);

alter table loopswap.community_posts drop constraint if exists community_posts_accepted_reply;
alter table loopswap.community_posts add constraint community_posts_accepted_reply
  foreign key (workspace_id, id, accepted_reply_id) references loopswap.community_replies(workspace_id, post_id, id);

create table if not exists loopswap.community_reactions (
  workspace_id text not null,
  post_id uuid not null,
  reply_id uuid,
  user_id uuid not null,
  created_at timestamptz not null default now(),
  foreign key (workspace_id, post_id) references loopswap.community_posts(workspace_id, id),
  foreign key (workspace_id, post_id, reply_id) references loopswap.community_replies(workspace_id, post_id, id),
  foreign key (workspace_id, user_id) references loopswap.profiles(workspace_id, user_id)
);

create table if not exists loopswap.community_reports (
  workspace_id text not null,
  post_id uuid not null,
  reporter_id uuid not null,
  reason text not null check (char_length(btrim(reason)) between 5 and 300),
  created_at timestamptz not null default now(),
  primary key (workspace_id, post_id, reporter_id),
  foreign key (workspace_id, post_id) references loopswap.community_posts(workspace_id, id),
  foreign key (workspace_id, reporter_id) references loopswap.profiles(workspace_id, user_id)
);

create unique index if not exists community_one_reaction_per_student on loopswap.community_reactions(
  workspace_id, post_id, user_id, coalesce(reply_id, '00000000-0000-0000-0000-000000000000'::uuid));
create index if not exists community_reaction_target
  on loopswap.community_reactions(workspace_id, post_id, reply_id);
create index if not exists community_feed
  on loopswap.community_posts(workspace_id, created_at desc) where deleted_at is null;
create index if not exists community_author_posts on loopswap.community_posts(workspace_id, author_id, created_at);
create index if not exists community_post_replies on loopswap.community_replies(workspace_id, post_id, created_at);
create index if not exists community_author_replies on loopswap.community_replies(workspace_id, author_id, created_at);
create index if not exists community_reporter_reports on loopswap.community_reports(workspace_id, reporter_id, created_at);

do $$ declare table_name text; begin
  foreach table_name in array array['community_posts', 'community_replies', 'community_reactions', 'community_reports'] loop
    execute format('alter table loopswap.%I enable row level security', table_name);
    execute format('revoke all on loopswap.%I from public, anon, authenticated', table_name);
    execute format('drop policy if exists api_access on loopswap.%I', table_name);
    execute format('create policy api_access on loopswap.%I for all to loopswap_api using (true) with check (true)', table_name);
  end loop;
end $$;

grant select, insert on loopswap.community_posts, loopswap.community_replies, loopswap.community_reports to loopswap_api;
grant select, insert, delete on loopswap.community_reactions to loopswap_api;
grant update (title, description, category, course_code, accepted_reply_id, edited_at, closed_at, deleted_at)
  on loopswap.community_posts to loopswap_api;
grant update (deleted_at) on loopswap.community_replies to loopswap_api;
commit;
