-- Миграция для уже настроенного Supabase-проекта RANDOM.
-- Удаляет прежнюю функциональность интересов и друзей.

drop policy if exists "friend profiles" on public.profiles;
drop policy if exists "friend stats" on public.stats;

drop function if exists public.claim_friend_code(text, text, text[]) cascade;
drop function if exists public.add_friend_by_code(text) cascade;
drop function if exists public.remove_friend(uuid) cascade;

drop table if exists public.friendships cascade;
drop table if exists public.locations cascade;

alter table if exists public.profiles
  drop column if exists interests,
  drop column if exists friend_code,
  drop column if exists share_location;
