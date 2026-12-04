-- Legacy ACC demo data. The two capability-scoped RPCs let each browser run
-- an isolated skill exchange. Direct table access is disabled for browser roles.
begin;
create table if not exists public.demo_markets (
  id uuid primary key, revision bigint not null default 0
);
create table if not exists public.profiles (
  id uuid primary key, demo_id uuid not null references public.demo_markets on delete cascade,
  student_id text, full_name text not null, dept text, semester text,
  completed_swaps int not null default 0, unique (demo_id, id)
);
create table if not exists public.swap_intents (
  id uuid primary key, demo_id uuid not null, user_id uuid not null, user_name text not null,
  offer_skill text not null, need_skill text not null, course_code text,
  duration_mins int not null check (duration_mins in (20,30,45)), slot text not null,
  campus_spot text not null, kind text not null check (kind in ('Micro-Help','Project Partner')),
  status text not null default 'open' check (status in ('open','in_ring','completed')),
  created_at timestamptz not null default now(), unique (demo_id, id),
  foreign key (demo_id,user_id) references public.profiles(demo_id,id)
);
create table if not exists public.swap_rings (
  id uuid primary key, demo_id uuid not null references public.demo_markets on delete cascade,
  cycle_length int not null check (cycle_length between 2 and 4),
  status text not null default 'proposed' check (status in ('proposed','locked','completed')),
  created_at timestamptz not null default now(), unique (demo_id,id)
);
create table if not exists public.ring_members (
  id uuid primary key default gen_random_uuid(), demo_id uuid not null, ring_id uuid not null,
  intent_id uuid not null unique, user_id uuid not null, user_name text not null,
  gives_skill text not null, helps_user_name text not null, receives_skill text not null,
  helped_by_user_name text not null, position int not null,
  accepted boolean not null default false, completed boolean not null default false,
  unique (ring_id,user_id), unique (ring_id,position),
  foreign key (demo_id,ring_id) references public.swap_rings(demo_id,id) on delete cascade,
  foreign key (demo_id,intent_id) references public.swap_intents(demo_id,id),
  foreign key (demo_id,user_id) references public.profiles(demo_id,id)
);
alter table public.demo_markets add column if not exists coordination jsonb not null default '{}'::jsonb;
alter table public.swap_intents drop constraint if exists swap_intents_status_check;
alter table public.swap_intents add constraint swap_intents_status_check check (status in ('open','in_ring','completed','withdrawn'));
alter table public.swap_rings drop constraint if exists swap_rings_status_check;
alter table public.swap_rings add constraint swap_rings_status_check check (status in ('proposed','locked','completed','cancelled'));
alter table public.ring_members drop constraint if exists ring_members_intent_id_key;
alter table public.demo_markets enable row level security;
alter table public.profiles enable row level security;
alter table public.swap_intents enable row level security;
alter table public.swap_rings enable row level security;
alter table public.ring_members enable row level security;
revoke all on public.demo_markets, public.profiles, public.swap_intents,
  public.swap_rings, public.ring_members from public, anon, authenticated;

drop policy if exists acc_demo_crud on public.profiles;
drop policy if exists acc_demo_crud on public.swap_intents;
drop policy if exists acc_demo_crud on public.swap_rings;
drop policy if exists acc_demo_crud on public.ring_members;

create or replace function public.loopswap_read(p_demo uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('revision', d.revision, 'market', jsonb_build_object(
    'profiles', coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',full_name) order by full_name)
      from public.profiles where demo_id=d.id), '[]'::jsonb),
    'intents', coalesce((select jsonb_agg(jsonb_build_object('id',id,'userId',user_id,'userName',user_name,
      'offerSkill',offer_skill,'needSkill',need_skill,'courseCode',course_code,'durationMins',duration_mins,
      'slot',slot,'campusSpot',campus_spot,'kind',kind,'status',status) order by created_at,id)
      from public.swap_intents where demo_id=d.id), '[]'::jsonb),
    'rings', coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'status',r.status,'members',
      (select jsonb_agg(jsonb_build_object('intentId',intent_id,'accepted',accepted,'completed',completed)
        order by position) from public.ring_members where ring_id=r.id))
        || coalesce(d.coordination -> r.id::text, '{}'::jsonb) order by r.created_at,r.id)
      from public.swap_rings r where r.demo_id=d.id), '[]'::jsonb)
  )) from public.demo_markets d where d.id=p_demo;
$$;

-- One transaction writes a whole demo revision. A stale tab must reload before writing.
create or replace function public.loopswap_save(p_demo uuid, p_revision bigint, p_market jsonb)
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare next_revision bigint;
begin
  insert into public.demo_markets(id) values (p_demo) on conflict do nothing;
  update public.demo_markets set revision=revision+1, coordination=coalesce((
    select jsonb_object_agg(r->>'id',
      coalesce(coordination -> (r->>'id'), '{}'::jsonb) ||
      jsonb_strip_nulls(jsonb_build_object('meetup',r->'meetup','messages',r->'messages')))
    from jsonb_array_elements(p_market->'rings') r
  ), '{}'::jsonb) where id=p_demo and revision=p_revision
    returning revision into next_revision;
  if next_revision is null then raise exception 'Demo changed. Refresh and retry.' using errcode='40001'; end if;

  delete from public.ring_members where demo_id=p_demo;
  delete from public.swap_rings where demo_id=p_demo;
  if coalesce((p_market->>'reset')::boolean, false) then
    delete from public.swap_intents where demo_id=p_demo;
  else
    delete from public.swap_intents where demo_id=p_demo and id not in
      (select (i->>'id')::uuid from jsonb_array_elements(p_market->'intents') i);
  end if;
  insert into public.profiles(id,demo_id,full_name)
    select (p->>'id')::uuid,p_demo,p->>'name' from jsonb_array_elements(p_market->'profiles') p
    on conflict (id) do nothing;
  insert into public.swap_intents(id,demo_id,user_id,user_name,offer_skill,need_skill,course_code,duration_mins,slot,campus_spot,kind,status)
    select (i->>'id')::uuid,p_demo,(i->>'userId')::uuid,i->>'userName',i->>'offerSkill',i->>'needSkill',
      i->>'courseCode',(i->>'durationMins')::int,i->>'slot',i->>'campusSpot',i->>'kind',i->>'status'
    from jsonb_array_elements(p_market->'intents') i
    on conflict (id) do update set status=excluded.status where swap_intents.demo_id=p_demo;
  insert into public.swap_rings(id,demo_id,cycle_length,status)
    select (r->>'id')::uuid,p_demo,jsonb_array_length(r->'members'),r->>'status' from jsonb_array_elements(p_market->'rings') r;
  insert into public.ring_members(demo_id,ring_id,intent_id,user_id,user_name,gives_skill,helps_user_name,
    receives_skill,helped_by_user_name,position,accepted,completed)
    select p_demo,(r->>'id')::uuid,i.id,i.user_id,i.user_name,i.offer_skill,receiver.user_name,
      i.need_skill,provider.user_name,m.n,(m.value->>'accepted')::boolean,(m.value->>'completed')::boolean
    from jsonb_array_elements(p_market->'rings') r
    cross join lateral jsonb_array_elements(r->'members') with ordinality m(value,n)
    cross join lateral (select jsonb_array_length(r->'members') as len) sz
    join public.swap_intents i on i.demo_id=p_demo and i.id=(m.value->>'intentId')::uuid
    join public.swap_intents receiver on receiver.demo_id=p_demo and receiver.id=
      ((r->'members')->((m.n % sz.len)::int)->>'intentId')::uuid
    join public.swap_intents provider on provider.demo_id=p_demo and provider.id=
      ((r->'members')->(((m.n+sz.len-2) % sz.len)::int)->>'intentId')::uuid;
  update public.profiles p set completed_swaps=(select count(*) from public.ring_members m
    join public.swap_rings r on r.id=m.ring_id where m.user_id=p.id and r.status='completed') where p.demo_id=p_demo;
  return next_revision;
end;
$$;
revoke all on function public.loopswap_read(uuid), public.loopswap_save(uuid,bigint,jsonb) from public;
grant execute on function public.loopswap_read(uuid), public.loopswap_save(uuid,bigint,jsonb) to anon, authenticated;
commit;
