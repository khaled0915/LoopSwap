-- Showcase personas span four different faculties so judges can see cross-department
-- interaction. Additive and rerunnable: insert or update only the showcase rows.
begin;
insert into loopswap.student_profile_details(workspace_id,user_id,details)
select 'showcase', p.user_id, jsonb_build_object('program', d.program, 'faculty', d.faculty)
from (values
  ('Khaled','BSc in Computer Science and Engineering','Faculty of Science and Technology'),
  ('Rafi','Bachelor of Business Administration','Faculty of Business Administration'),
  ('Nusrat','BA in English','Faculty of Arts and Social Sciences'),
  ('Tanvir','BSc in Electrical and Electronic Engineering','Faculty of Engineering')
) as d(name,program,faculty)
join loopswap.profiles p on p.display_name=d.name and p.workspace_id='showcase'
on conflict(workspace_id,user_id) do update set
  details = loopswap.student_profile_details.details || excluded.details;
commit;
