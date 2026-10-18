-- PokerVerse MVP schema.
-- The browser never talks to Supabase: only the game server does, using the
-- service-role key. RLS is enabled on every table with NO policies, so the
-- public anon/authenticated roles can read or write nothing.

-- ------------------------------------------------------------------ tables

create table public.profiles (
  id          uuid primary key default gen_random_uuid(),
  nickname    text not null check (char_length(nickname) between 2 and 16),
  avatar      text not null,
  chips       bigint not null default 0 check (chips >= 0),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Every chip movement, so balances can always be audited / recomputed:
-- profiles.chips = sum(delta) for that user.
create table public.chip_transactions (
  id             bigint generated always as identity primary key,
  user_id        uuid not null references public.profiles(id) on delete cascade,
  delta          bigint not null,
  balance_after  bigint not null,
  reason         text not null check (reason in ('signup', 'refill', 'buy_in', 'cash_out', 'recovery')),
  table_code     text,
  created_at     timestamptz not null default now()
);
create index chip_transactions_user_idx on public.chip_transactions (user_id, created_at desc);

-- Chips currently on a table (one seat per user). Synced after every hand so a
-- server restart can return them (see recover_orphans).
create table public.table_seats (
  user_id     uuid primary key references public.profiles(id) on delete cascade,
  table_code  text not null,
  stack       bigint not null check (stack >= 0),
  updated_at  timestamptz not null default now()
);

create table public.hands (
  id          uuid primary key default gen_random_uuid(),
  table_code  text not null,
  variant     text not null default 'holdem',
  hand_no     int not null,
  board       text[] not null default '{}',
  pot         bigint not null,
  winners     jsonb not null,
  players     jsonb not null,
  ended_at    timestamptz not null default now()
);
create index hands_table_idx on public.hands (table_code, ended_at desc);

-- ------------------------------------------------------------------ RLS

alter table public.profiles          enable row level security;
alter table public.chip_transactions enable row level security;
alter table public.table_seats       enable row level security;
alter table public.hands             enable row level security;

-- No policies on purpose: deny everything to anon/authenticated.
revoke all on public.profiles, public.chip_transactions, public.table_seats, public.hands from anon, authenticated;

-- ------------------------------------------------------------------ chip functions

-- The single place where chips change. Atomic: balance update + ledger row.
create or replace function public.chip_move(p_user uuid, p_delta bigint, p_reason text, p_table text default null)
returns bigint
language plpgsql security definer set search_path = public
as $$
declare
  v_balance bigint;
begin
  update profiles
     set chips = chips + p_delta, updated_at = now()
   where id = p_user and chips + p_delta >= 0
  returning chips into v_balance;

  if not found then
    if exists (select 1 from profiles where id = p_user) then
      raise exception 'insufficient_chips';
    end if;
    raise exception 'user_not_found';
  end if;

  insert into chip_transactions (user_id, delta, balance_after, reason, table_code)
  values (p_user, p_delta, v_balance, p_reason, p_table);
  return v_balance;
end $$;

create or replace function public.create_guest(p_nickname text, p_avatar text)
returns public.profiles
language plpgsql security definer set search_path = public
as $$
declare
  v profiles;
begin
  insert into profiles (nickname, avatar) values (p_nickname, p_avatar) returning * into v;
  perform chip_move(v.id, 10000, 'signup');
  select * into v from profiles where id = v.id;
  return v;
end $$;

create or replace function public.buy_in(p_user uuid, p_table text, p_amount bigint)
returns bigint
language plpgsql security definer set search_path = public
as $$
declare
  v_balance bigint;
begin
  if p_amount <= 0 then raise exception 'invalid_amount'; end if;
  perform 1 from profiles where id = p_user for update;  -- serialize per user
  if exists (select 1 from table_seats where user_id = p_user) then
    raise exception 'already_seated';
  end if;
  v_balance := chip_move(p_user, -p_amount, 'buy_in', p_table);
  insert into table_seats (user_id, table_code, stack) values (p_user, p_table, p_amount);
  return v_balance;
end $$;

-- Idempotent: if the seat row is already gone, nothing is credited twice.
create or replace function public.cash_out(p_user uuid, p_stack bigint)
returns bigint
language plpgsql security definer set search_path = public
as $$
declare
  v_table text;
begin
  if p_stack < 0 then raise exception 'invalid_amount'; end if;
  perform 1 from profiles where id = p_user for update;
  delete from table_seats where user_id = p_user returning table_code into v_table;
  if not found then
    return (select chips from profiles where id = p_user);
  end if;
  return chip_move(p_user, p_stack, 'cash_out', v_table);
end $$;

create or replace function public.sync_stacks(p_table text, p_stacks jsonb)
returns void
language sql security definer set search_path = public
as $$
  update table_seats ts
     set stack = (e->>'stack')::bigint, updated_at = now()
    from jsonb_array_elements(p_stacks) e
   where ts.user_id = (e->>'user_id')::uuid
     and ts.table_code = p_table;
$$;

create or replace function public.refill(p_user uuid)
returns bigint
language plpgsql security definer set search_path = public
as $$
declare
  v_chips bigint;
begin
  select chips into v_chips from profiles where id = p_user for update;
  if not found then raise exception 'user_not_found'; end if;
  if v_chips >= 500 or exists (select 1 from table_seats where user_id = p_user) then
    raise exception 'not_eligible';
  end if;
  return chip_move(p_user, 10000 - v_chips, 'refill');
end $$;

-- Called once when the game server boots: any seat rows are leftovers from a
-- restart/crash, so give those chips back.
create or replace function public.recover_orphans()
returns int
language plpgsql security definer set search_path = public
as $$
declare
  r record;
  n int := 0;
begin
  for r in select * from table_seats for update loop
    delete from table_seats where user_id = r.user_id;
    if r.stack > 0 then
      perform chip_move(r.user_id, r.stack, 'recovery', r.table_code);
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- Only the service role (game server) may call these.
revoke all on function
  public.chip_move(uuid, bigint, text, text),
  public.create_guest(text, text),
  public.buy_in(uuid, text, bigint),
  public.cash_out(uuid, bigint),
  public.sync_stacks(text, jsonb),
  public.refill(uuid),
  public.recover_orphans()
from public, anon, authenticated;

grant execute on function
  public.chip_move(uuid, bigint, text, text),
  public.create_guest(text, text),
  public.buy_in(uuid, text, bigint),
  public.cash_out(uuid, bigint),
  public.sync_stacks(text, jsonb),
  public.refill(uuid),
  public.recover_orphans()
to service_role;
