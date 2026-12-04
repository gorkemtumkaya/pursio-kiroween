-- Shared limits on calls that spend the default LLM key (bug APP-SEC-01).
-- Apply after 20261121000200_founding_members.sql, and BEFORE deploying the code that calls
-- rate_limit_consume: without the function, every path build and intake call that uses the
-- default key is refused.
--
-- The limits used to live in the memory of each server instance. Now every instance counts
-- in this table. One call is counted against several keys at once (the user, the client
-- address, the whole app), and only when every key is under its limit.
--
-- Only the service role reaches the table. RLS is on with no policies, and anon and
-- authenticated have no table privileges. The function is security definer and executable
-- by service_role only. A key holds a user id or a client address, so rows are deleted
-- 25 hours after they are written (the longest window is 24 hours).

create table public.rate_limit_hits (
  limit_key text not null,
  hit_at    timestamptz not null default now()
);

create index rate_limit_hits_key_at on public.rate_limit_hits (limit_key, hit_at);

-- Server-only access: RLS on, no policies, no Client role privileges.
alter table public.rate_limit_hits enable row level security;

revoke all on public.rate_limit_hits from public, anon, authenticated;
grant select, insert, delete on public.rate_limit_hits to service_role;

-- Count one call against every check, or against none.
-- p_checks: [{ "key": text, "limit": int, "window_s": int }, ...], 1 to 8 entries. A key is at
-- its limit when it has "limit" hits or more in the last "window_s" seconds (a sliding window).
-- Returns -1 when the call was counted, else the 0-based index of the first check at its limit;
-- then nothing is counted. An advisory lock per key, taken in key order, serializes concurrent
-- instances without deadlocks. A limit of 0 refuses every call.
create function public.rate_limit_consume(p_checks jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_check record;
  v_now   timestamptz;
  v_count integer;
begin
  if p_checks is null or jsonb_typeof(p_checks) <> 'array' then
    raise exception 'bad_arguments' using errcode = '22023';
  end if;
  if jsonb_array_length(p_checks) < 1 or jsonb_array_length(p_checks) > 8 then
    raise exception 'bad_arguments' using errcode = '22023';
  end if;
  if exists (
    select 1
    from jsonb_array_elements(p_checks) as t(c)
    where coalesce(t.c->>'key', '') = ''
       or length(t.c->>'key') > 200
       or (t.c->>'limit') is null
       or (t.c->>'window_s') is null
       or (t.c->>'limit')::integer < 0
       or (t.c->>'window_s')::integer < 1
       or (t.c->>'window_s')::integer > 86400
  ) then
    raise exception 'bad_arguments' using errcode = '22023';
  end if;

  for v_check in
    select distinct t.c->>'key' as limit_key
    from jsonb_array_elements(p_checks) as t(c)
    order by 1
  loop
    perform pg_advisory_xact_lock(hashtextextended('rate_limit:' || v_check.limit_key, 0));
  end loop;

  -- Read the clock after the locks, so a call that waited is checked against the present.
  v_now := clock_timestamp();

  for v_check in
    select (t.ord - 1)::integer as idx,
           t.c->>'key' as limit_key,
           (t.c->>'limit')::integer as max_hits,
           (t.c->>'window_s')::integer as window_s
    from jsonb_array_elements(p_checks) with ordinality as t(c, ord)
    order by t.ord
  loop
    select count(*) into v_count
    from public.rate_limit_hits h
    where h.limit_key = v_check.limit_key
      and h.hit_at > v_now - make_interval(secs => v_check.window_s);
    if v_count >= v_check.max_hits then
      return v_check.idx;
    end if;
  end loop;

  insert into public.rate_limit_hits (limit_key, hit_at)
  select t.c->>'key', v_now
  from jsonb_array_elements(p_checks) as t(c);
  return -1;
end;
$$;

revoke execute on function public.rate_limit_consume(jsonb) from public, anon, authenticated;
grant execute on function public.rate_limit_consume(jsonb) to service_role;

-- Hourly cleanup. The longest window is 24 hours, so a row older than 25 hours is never read.
-- The job is idempotent: an existing job of the same name is unscheduled first.
create extension if not exists pg_cron;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'rate-limit-cleanup') then
    perform cron.unschedule('rate-limit-cleanup');
  end if;
end
$$;

select cron.schedule(
  'rate-limit-cleanup',
  '17 * * * *',
  $job$
  delete from public.rate_limit_hits where hit_at < now() - interval '25 hours';
  $job$
);

-- Rollback (run by hand, after the code that calls the function is rolled back):
--   select cron.unschedule('rate-limit-cleanup');
--   drop function public.rate_limit_consume(jsonb);
--   drop table public.rate_limit_hits;
