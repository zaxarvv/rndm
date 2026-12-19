-- Полный сброс схемы приложения RANDOM.
-- Удаляет все таблицы, функции и триггеры проекта (auth.users и аккаунты не трогает).
--
-- Как использовать:
--   1. Supabase Dashboard -> SQL Editor -> New query -> вставь этот файл -> Run.
--   2. Там же выполни supabase/schema.sql заново.
-- То же самое можно делать в pgAdmin: подключись к базе и выполни через Query Tool.
--
-- После сброса: вход/регистрация и .env остаются прежними, а профили, приключения
-- и статистика начнутся с чистого листа.

drop table if exists public.locations cascade;
drop table if exists public.visited_places cascade;
drop table if exists public.adventures cascade;
drop table if exists public.stats cascade;
drop table if exists public.profiles cascade;

drop function if exists public.handle_new_profile() cascade;
