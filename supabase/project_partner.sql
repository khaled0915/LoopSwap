-- Project Partner Finder: students publish projects and recruit teammates.
--
-- Visibility rules: project posts are visible to every student in the workspace (they are
-- recruitment posts, public by nature). Applications are visible only to the project owner
-- and their own author. Team messages are visible only to members (owner + accepted).
-- All enforcement is server-side; browser roles hold nothing, exactly like every other table.
--
-- Team membership is derived: the owner plus applications in 'accepted' status that have not
-- been removed ('removed' status). Team Full is a stored status set in the same transaction
-- as the acceptance that fills the last seat, and recomputed when a member leaves or is
-- removed or the owner reopens.
--
-- Additive and rerunnable.
begin;

create table if not exists loopswap.project_posts (
  workspace_id text not null,
  id uuid not null,
  owner_id uuid not null,
  title text not null check (char_length(title) between 5 and 80),
  description text not null check (char_length(description) between 10 and 1500),
  category text not null check (category in ('Academic Project','Research','Hackathon','Competition','Startup','Other')),
  objectives text not null check (char_length(objectives) between 2 and 600),
  required_skills text[] not null check (cardinality(required_skills) between 1 and 6),
  desired_roles text[] not null check (cardinality(desired_roles) between 1 and 4),
  max_team_size integer not null check (max_team_size between 2 and 8),
  duration text not null check (char_length(duration) between 2 and 60),
  availability text not null check (char_length(availability) between 2 and 120),
  collaboration text not null check (collaboration in ('on campus','online','either')),
  status text not null default 'open' check (status in ('open','team_full','closed','completed')),
  ai_analysis jsonb,
  created_at timestamptz not null default now(),
  status_changed_at timestamptz,
  primary key (workspace_id,id),
  foreign key (workspace_id,owner_id) references loopswap.profiles(workspace_id,user_id)
);

create table if not exists loopswap.project_applications (
  workspace_id text not null,
  project_id uuid not null,
  applicant_id uuid not null,
  skills text[] not null check (cardinality(skills) between 1 and 6),
  contribution text not null check (char_length(contribution) between 2 and 300),
  experience text not null check (char_length(experience) between 2 and 400),
  availability text not null check (char_length(availability) between 2 and 120),
  motivation text not null check (char_length(motivation) between 2 and 400),
  status text not null default 'pending' check (status in ('pending','accepted','rejected','withdrawn','removed')),
  compatibility jsonb,
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  primary key (workspace_id,project_id,applicant_id),
  foreign key (workspace_id,project_id) references loopswap.project_posts(workspace_id,id),
  foreign key (workspace_id,applicant_id) references loopswap.profiles(workspace_id,user_id)
);

create table if not exists loopswap.project_messages (
  workspace_id text not null,
  project_id uuid not null,
  id uuid not null default gen_random_uuid(),
  author_id uuid not null,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now(),
  primary key (workspace_id,project_id,id),
  foreign key (workspace_id,project_id) references loopswap.project_posts(workspace_id,id),
  foreign key (workspace_id,author_id) references loopswap.profiles(workspace_id,user_id)
);

-- Persistent notifications, same derivation-friendly pattern as quick help: written when the
-- event happens, rows survive state changes as honest history.
create table if not exists loopswap.project_notifications (
  workspace_id text not null,
  id uuid not null default gen_random_uuid(),
  user_id uuid not null,
  project_id uuid not null,
  kind text not null check (kind in ('application','accepted','rejected','removed','team_full')),
  title text not null,
  body text not null,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (workspace_id,id),
  foreign key (workspace_id,user_id) references loopswap.profiles(workspace_id,user_id),
  foreign key (workspace_id,project_id) references loopswap.project_posts(workspace_id,id)
);

alter table loopswap.project_posts enable row level security;
alter table loopswap.project_applications enable row level security;
alter table loopswap.project_messages enable row level security;
alter table loopswap.project_notifications enable row level security;

revoke all on loopswap.project_posts from public, anon, authenticated;
revoke all on loopswap.project_applications from public, anon, authenticated;
revoke all on loopswap.project_messages from public, anon, authenticated;
revoke all on loopswap.project_notifications from public, anon, authenticated;

drop policy if exists api_access on loopswap.project_posts;
create policy api_access on loopswap.project_posts for all to loopswap_api using (true) with check (true);
drop policy if exists api_access on loopswap.project_applications;
create policy api_access on loopswap.project_applications for all to loopswap_api using (true) with check (true);
drop policy if exists api_access on loopswap.project_messages;
create policy api_access on loopswap.project_messages for all to loopswap_api using (true) with check (true);
drop policy if exists api_access on loopswap.project_notifications;
create policy api_access on loopswap.project_notifications for all to loopswap_api using (true) with check (true);

grant select, insert on loopswap.project_posts to loopswap_api;
grant update (status, ai_analysis, status_changed_at) on loopswap.project_posts to loopswap_api;
grant select, insert on loopswap.project_applications to loopswap_api;
grant update (status, responded_at, compatibility) on loopswap.project_applications to loopswap_api;
grant select, insert on loopswap.project_messages to loopswap_api;
grant select, insert on loopswap.project_notifications to loopswap_api;
grant update (read_at) on loopswap.project_notifications to loopswap_api;

commit;
