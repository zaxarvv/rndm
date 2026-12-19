-- Удаление финансового бюджета из существующей базы RANDOM.
-- Выполни в Supabase SQL Editor один раз после обновления приложения.
alter table if exists public.adventures
  drop column if exists money_budget;
