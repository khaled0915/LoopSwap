-- Apply after skill_exchange.sql. Profile details are private to their owner through the API.
begin;
create table if not exists loopswap.student_profile_details (
  workspace_id text not null,
  user_id uuid not null,
  details jsonb not null check (jsonb_typeof(details) = 'object'),
  primary key (workspace_id,user_id),
  foreign key (workspace_id,user_id) references loopswap.profiles(workspace_id,user_id) on delete cascade
);
alter table loopswap.student_profile_details enable row level security;
revoke all on loopswap.student_profile_details from public, anon, authenticated;
drop policy if exists api_access on loopswap.student_profile_details;
create policy api_access on loopswap.student_profile_details for all to loopswap_api using (true) with check (true);
grant select, insert on loopswap.student_profile_details to loopswap_api;
grant update (details) on loopswap.student_profile_details to loopswap_api;
grant update (display_name) on loopswap.profiles to loopswap_api;
commit;
