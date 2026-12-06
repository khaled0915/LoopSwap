-- Restrict new email accounts at the Auth boundary. Existing accounts keep their access.
-- Apply after the six base scripts and after provisioning the showcase accounts. Rerunnable.
begin;
create or replace function loopswap.require_student_signup()
returns trigger language plpgsql set search_path = '' as $$
declare
  account_email text := new.email;
  app_metadata jsonb;
begin
  -- The deferred check runs at commit because Supabase Auth adds admin app_metadata with an UPDATE after the INSERT.
  if tg_when = 'AFTER' then
    select u.email, u.raw_app_meta_data into account_email, app_metadata from auth.users u where u.id = new.id;
    if not found then return null; end if;
  end if;
  if account_email ~* '^[^@[:space:]]+@student[.]aiub[.]edu$' then
    return new;
  end if;
  if lower(account_email) in ('khaled@loopswap.example','rafi@loopswap.example',
                              'nusrat@loopswap.example','tanvir@loopswap.example') then
    -- Only the admin provisioning API can set app metadata.
    if tg_when = 'BEFORE' or app_metadata ->> 'loopswap_showcase' = 'true' then
      return new;
    end if;
  end if;
  raise exception 'Use an AIUB student email to create an account.' using errcode = 'check_violation';
end;
$$;
revoke all on function loopswap.require_student_signup() from public;
-- The immediate check rejects other addresses before Supabase Auth sends a confirmation email.
create or replace trigger require_loopswap_student_signup before insert on auth.users
for each row execute function loopswap.require_student_signup();
drop trigger if exists confirm_loopswap_showcase_signup on auth.users;
create constraint trigger confirm_loopswap_showcase_signup after insert on auth.users
deferrable initially deferred for each row execute function loopswap.require_student_signup();
commit;
