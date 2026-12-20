-- Run this once in your free Supabase SQL Editor to enable Crowd-Sourced Live Rarity!
-- Live 2-Phone Multiplayer Rooms use Supabase Realtime Broadcast (zero extra tables needed).

create table if not exists public.word_stats (
  category_id text not null,
  word_key text not null,
  count bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key (category_id, word_key)
);

alter table public.word_stats enable row level security;

create policy "Anyone can read word_stats"
  on public.word_stats
  for select
  using (true);

create or replace function public.increment_word_stat(
  p_category_id text,
  p_word_key text
)
returns void
language plpgsql
security definer
as $$
begin
  insert into public.word_stats (category_id, word_key, count, updated_at)
  values (p_category_id, lower(trim(p_word_key)), 1, now())
  on conflict (category_id, word_key)
  do update set
    count = public.word_stats.count + 1,
    updated_at = now();
end;
$$;

grant execute on function public.increment_word_stat(text, text) to anon, authenticated;
