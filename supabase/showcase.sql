-- In the preview project's Authentication → Users page, create these four
-- test users with unique passwords. Run this script before opening sign-ups.
begin;
lock table loopswap.profiles in share row exclusive mode;

create temporary table showcase_people(email text primary key, display_name text not null) on commit drop;
insert into showcase_people values
  ('khaled@loopswap.example','Khaled'), ('rafi@loopswap.example','Rafi'),
  ('nusrat@loopswap.example','Nusrat'), ('tanvir@loopswap.example','Tanvir');

do $$ begin
  if (select count(*) from showcase_people s join auth.users u on lower(u.email)=s.email) <> 4 then
    raise exception 'Create the four showcase Auth users first.';
  end if;
  if exists (select 1 from showcase_people s join auth.users u on lower(u.email)=s.email
    join loopswap.profiles p on p.user_id=u.id where p.workspace_id <> 'showcase') then
    raise exception 'A showcase address already belongs to a campus profile.';
  end if;
end $$;

insert into loopswap.profiles(user_id,workspace_id,display_name)
select u.id,'showcase',s.display_name from showcase_people s join auth.users u on lower(u.email)=s.email
on conflict(user_id) do update set display_name=excluded.display_name
  where loopswap.profiles.workspace_id='showcase';

-- The first run creates the same four requests as Reset Demo Requests.
insert into loopswap.intents(workspace_id,id,user_id,offer_skill,need_skill,slot,campus_spot,duration_mins,kind,status)
select 'showcase',gen_random_uuid(),p.user_id,d.offer,d.need,'Online Evening',d.spot,30,d.kind,'open'
from (values
  ('Rafi','figma','algorithms','Library 4F','Micro-Help'),
  ('Nusrat','algorithms','docker','Online','Micro-Help'),
  ('Tanvir','sql','python','Online','Project Partner'),
  ('Tanvir','assembly','latex','Annex 3','Micro-Help')
) as d(name,offer,need,spot,kind)
join loopswap.profiles p on p.display_name=d.name and p.workspace_id='showcase'
where not exists (select 1 from loopswap.intents where workspace_id='showcase');
commit;
