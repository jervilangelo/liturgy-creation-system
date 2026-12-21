-- Sign-in brute-force protection for POST /api/login (see shared/loginPolicy.ts and api/login.ts).
--
-- Everything is keyed by HMAC-SHA256 values computed on the server with AUTH_GUARD_SECRET, so the
-- database never holds an IP address, a username or a password. The tables live in a schema that
-- the Data API does not expose, have RLS on and grant nothing to anon or authenticated users; the
-- three functions below are the only way in, and only the service role may call them.
--
-- An attempt is counted *before* the password is checked, under a row lock, so simultaneous
-- requests cannot slip past the limit. A success clears the counters; a service error gives the
-- attempt back. All timestamps come from the database clock.

create schema if not exists auth_guard;
revoke all on schema auth_guard from public;

-- Failure counters. scope 'pair' = client + account (the 3-attempt ladder); 'client' = one client
-- across every username (a looser ladder against username rotation).
create table auth_guard.throttles (
  scope text not null check (scope in ('pair', 'client')),
  key text not null check (key ~ '^[0-9a-f]{64}$'),
  failures integer not null default 0 check (failures >= 0),
  last_failed_at timestamptz,
  cooldown_until timestamptz,
  attempt_id uuid,
  prev_last_failed_at timestamptz,
  prev_cooldown_until timestamptz,
  expires_at timestamptz not null,
  primary key (scope, key)
);
create index throttles_expires_idx on auth_guard.throttles (expires_at);

-- Client + account pairs that signed in successfully recently; exempt from the account-wide brake.
create table auth_guard.known_clients (
  key text primary key check (key ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null
);
create index known_clients_expires_idx on auth_guard.known_clients (expires_at);

-- Minimal security log: what happened and when, with short key prefixes for correlation only.
create table auth_guard.events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  event text not null check (event in ('failure', 'cooldown', 'rejected', 'throttled', 'success', 'error')),
  pair text not null,
  account text not null,
  failures integer,
  cooldown_seconds integer
);
create index events_at_idx on auth_guard.events (at);
create index events_account_failures_idx on auth_guard.events (account, at) where event = 'failure';

alter table auth_guard.throttles enable row level security;
alter table auth_guard.known_clients enable row level security;
alter table auth_guard.events enable row level security;
revoke all on all tables in schema auth_guard from public;
revoke all on all sequences in schema auth_guard from public;

-- Cooldown after `failures` consecutive failures: none below the threshold, then base * 2^n, capped.
create function auth_guard.cooldown(failures integer, threshold integer, base integer, cap integer)
returns integer language sql immutable set search_path = '' as $$
  select case when failures < threshold then 0
              else least(cap::bigint, base::bigint * power(2, least(failures - threshold, 30))::bigint)::integer end
$$;

create function auth_guard.setting(policy jsonb, name text, fallback integer)
returns integer language sql immutable set search_path = '' as $$
  select coalesce((policy ->> name)::integer, fallback)
$$;

-- Starts an attempt: refuses it during a cooldown or the account-wide brake, otherwise counts it.
create function public.auth_guard_begin(p_pair text, p_client text, p_account text, p_policy jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_now timestamptz := clock_timestamp();
  v_threshold integer := auth_guard.setting(p_policy, 'threshold', 3);
  v_base integer := auth_guard.setting(p_policy, 'baseSeconds', 30);
  v_cap integer := auth_guard.setting(p_policy, 'capSeconds', 3600);
  v_idle interval := make_interval(secs => auth_guard.setting(p_policy, 'inactivitySeconds', 86400));
  v_client_threshold integer := auth_guard.setting(p_policy, 'clientThreshold', 10);
  v_pair auth_guard.throttles;
  v_client auth_guard.throttles;
  v_retry timestamptz;
  v_attempt uuid := gen_random_uuid();
  v_pair_cd integer;
  v_client_cd integer;
begin
  if p_pair !~ '^[0-9a-f]{64}$' or p_client !~ '^[0-9a-f]{64}$' or p_account !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid key' using errcode = '22023';
  end if;

  -- Bounded housekeeping, so old records never pile up.
  delete from auth_guard.throttles where ctid in (select ctid from auth_guard.throttles where expires_at < v_now limit 200);
  delete from auth_guard.known_clients where ctid in (select ctid from auth_guard.known_clients where expires_at < v_now limit 200);
  delete from auth_guard.events where ctid in (
    select ctid from auth_guard.events
    where at < v_now - make_interval(secs => auth_guard.setting(p_policy, 'eventRetentionSeconds', 2592000)) limit 500);

  -- Lock both counters, always pair before client, so concurrent attempts queue instead of racing.
  insert into auth_guard.throttles (scope, key, expires_at) values ('pair', p_pair, v_now + v_idle) on conflict do nothing;
  insert into auth_guard.throttles (scope, key, expires_at) values ('client', p_client, v_now + v_idle) on conflict do nothing;
  select * into v_pair from auth_guard.throttles where scope = 'pair' and key = p_pair for update;
  select * into v_client from auth_guard.throttles where scope = 'client' and key = p_client for update;

  -- A day without failures forgets them.
  if v_pair.last_failed_at < v_now - v_idle then
    v_pair.failures := 0; v_pair.cooldown_until := null;
  end if;
  if v_client.last_failed_at < v_now - v_idle then
    v_client.failures := 0; v_client.cooldown_until := null;
  end if;

  -- During a cooldown: refuse without counting or extending anything.
  v_retry := greatest(v_pair.cooldown_until, v_client.cooldown_until);
  if v_retry > v_now then
    insert into auth_guard.events (event, pair, account, failures) values ('rejected', left(p_pair, 16), left(p_account, 16), v_pair.failures);
    return jsonb_build_object('allowed', false, 'retryAt', v_retry, 'serverNow', v_now);
  end if;

  -- Account-wide brake against distributed guessing; clients that signed in before are exempt,
  -- so a stranger can't lock out the people who use the account.
  if not exists (select 1 from auth_guard.known_clients where key = p_pair and expires_at > v_now)
     and (select count(*) from auth_guard.events
          where account = left(p_account, 16) and event = 'failure'
            and at > v_now - make_interval(secs => auth_guard.setting(p_policy, 'accountWindowSeconds', 900)))
         >= auth_guard.setting(p_policy, 'accountLimit', 50) then
    insert into auth_guard.events (event, pair, account) values ('throttled', left(p_pair, 16), left(p_account, 16));
    return jsonb_build_object('allowed', false, 'scope', 'account', 'serverNow', v_now,
      'retryAt', v_now + make_interval(secs => auth_guard.setting(p_policy, 'accountRetrySeconds', 60)));
  end if;

  -- Count the attempt now, with the cooldown it earns if it fails.
  v_pair_cd := auth_guard.cooldown(v_pair.failures + 1, v_threshold, v_base, v_cap);
  v_client_cd := auth_guard.cooldown(v_client.failures + 1, v_client_threshold, v_base, v_cap);
  update auth_guard.throttles set
    failures = v_pair.failures + 1,
    prev_last_failed_at = last_failed_at, prev_cooldown_until = cooldown_until,
    last_failed_at = v_now,
    cooldown_until = case when v_pair_cd > 0 then v_now + make_interval(secs => v_pair_cd) end,
    attempt_id = v_attempt, expires_at = v_now + v_idle
  where scope = 'pair' and key = p_pair;
  update auth_guard.throttles set
    failures = v_client.failures + 1,
    prev_last_failed_at = last_failed_at, prev_cooldown_until = cooldown_until,
    last_failed_at = v_now,
    cooldown_until = case when v_client_cd > 0 then v_now + make_interval(secs => v_client_cd) end,
    attempt_id = v_attempt, expires_at = v_now + v_idle
  where scope = 'client' and key = p_client;

  return jsonb_build_object(
    'allowed', true, 'attempt', v_attempt, 'serverNow', v_now,
    'failures', v_pair.failures + 1,
    'remaining', greatest(0, v_threshold - (v_pair.failures + 1)),
    'retryAt', greatest(
      case when v_pair_cd > 0 then v_now + make_interval(secs => v_pair_cd) end,
      case when v_client_cd > 0 then v_now + make_interval(secs => v_client_cd) end));
end
$$;

-- Ends an attempt: 'success' clears the counters, 'failure' keeps the count already made,
-- 'error' (the sign-in service failed) gives the attempt back.
create function public.auth_guard_finish(p_pair text, p_client text, p_account text, p_attempt uuid, p_outcome text, p_policy jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_now timestamptz := clock_timestamp();
  v_failures integer;
  v_cooldown timestamptz;
begin
  if p_pair !~ '^[0-9a-f]{64}$' or p_client !~ '^[0-9a-f]{64}$' or p_account !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid key' using errcode = '22023';
  end if;
  if p_outcome = 'success' then
    delete from auth_guard.throttles where (scope = 'pair' and key = p_pair) or (scope = 'client' and key = p_client);
    insert into auth_guard.known_clients (key, expires_at)
    values (p_pair, v_now + make_interval(secs => auth_guard.setting(p_policy, 'knownClientSeconds', 2592000)))
    on conflict (key) do update set expires_at = excluded.expires_at;
    insert into auth_guard.events (event, pair, account) values ('success', left(p_pair, 16), left(p_account, 16));
  elsif p_outcome = 'failure' then
    select failures, cooldown_until into v_failures, v_cooldown
    from auth_guard.throttles where scope = 'pair' and key = p_pair;
    insert into auth_guard.events (event, pair, account, failures) values ('failure', left(p_pair, 16), left(p_account, 16), v_failures);
    if v_cooldown > v_now then
      insert into auth_guard.events (event, pair, account, failures, cooldown_seconds)
      values ('cooldown', left(p_pair, 16), left(p_account, 16), v_failures, ceil(extract(epoch from v_cooldown - v_now))::integer);
    end if;
  elsif p_outcome = 'error' then
    update auth_guard.throttles set
      failures = greatest(failures - 1, 0),
      last_failed_at = prev_last_failed_at, cooldown_until = prev_cooldown_until, attempt_id = null
    where ((scope = 'pair' and key = p_pair) or (scope = 'client' and key = p_client)) and attempt_id = p_attempt;
    insert into auth_guard.events (event, pair, account) values ('error', left(p_pair, 16), left(p_account, 16));
  else
    raise exception 'invalid outcome' using errcode = '22023';
  end if;
  return jsonb_build_object('serverNow', v_now);
end
$$;

-- Read-only: the cooldown currently in force for this client and account, if any.
create function public.auth_guard_status(p_pair text, p_client text, p_policy jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_now timestamptz := clock_timestamp();
  v_idle interval := make_interval(secs => auth_guard.setting(p_policy, 'inactivitySeconds', 86400));
  v_retry timestamptz;
begin
  if p_pair !~ '^[0-9a-f]{64}$' or p_client !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid key' using errcode = '22023';
  end if;
  select max(cooldown_until) into v_retry from auth_guard.throttles
  where ((scope = 'pair' and key = p_pair) or (scope = 'client' and key = p_client))
    and last_failed_at >= v_now - v_idle;
  return jsonb_build_object('retryAt', case when v_retry > v_now then v_retry end, 'serverNow', v_now);
end
$$;

revoke all on function auth_guard.cooldown(integer, integer, integer, integer) from public;
revoke all on function auth_guard.setting(jsonb, text, integer) from public;
revoke all on function public.auth_guard_begin(text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.auth_guard_finish(text, text, text, uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.auth_guard_status(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.auth_guard_begin(text, text, text, jsonb) to service_role;
grant execute on function public.auth_guard_finish(text, text, text, uuid, text, jsonb) to service_role;
grant execute on function public.auth_guard_status(text, text, jsonb) to service_role;
