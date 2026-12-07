-- Community Board: department-independent categories need a longer category column,
-- and Academic Course posts require a free-text course name alongside the optional code.
-- Additive and rerunnable. Apply after community_board.sql.
begin;
alter table loopswap.community_posts drop constraint if exists community_posts_category_check;
alter table loopswap.community_posts
  add constraint community_posts_category_check check (char_length(btrim(category)) between 1 and 48);
alter table loopswap.community_posts add column if not exists course_name text;
alter table loopswap.community_posts drop constraint if exists community_posts_course_name_check;
alter table loopswap.community_posts
  add constraint community_posts_course_name_check check (course_name is null or char_length(btrim(course_name)) between 1 and 80);
grant update (course_name) on loopswap.community_posts to loopswap_api;
commit;
