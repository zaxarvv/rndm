import { supabase } from '@/supabase/client';

export const LOGIN_MIN_LENGTH = 3;
export const LOGIN_MAX_LENGTH = 20;
export const PASSWORD_MIN_LENGTH = 6;
const LOGIN_PATTERN = /^[a-zA-Z0-9](?:[a-zA-Z0-9._-]*[a-zA-Z0-9])?$/;
const AUTH_DOMAIN = 'accounts.random.invalid';

export type Session = { login: string; signedInAt: string };
export type AuthResult = { ok: true } | { ok: false; error: string };
export type Account = { login: string };

export function normalizeLogin(login: string): string { return login.trim().toLowerCase(); }
export function validateLogin(login: string): string | null {
  const value = normalizeLogin(login);
  if (value.length < LOGIN_MIN_LENGTH) return `Логин — минимум ${LOGIN_MIN_LENGTH} символа`;
  if (value.length > LOGIN_MAX_LENGTH) return `Логин — максимум ${LOGIN_MAX_LENGTH} символов`;
  if (!LOGIN_PATTERN.test(value)) return 'Логин: латиница, цифры и символы . _ -';
  return null;
}
export function validatePassword(password: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) return `Пароль — минимум ${PASSWORD_MIN_LENGTH} символов`;
  return null;
}
function loginEmail(login: string) { return `${normalizeLogin(login)}@${AUTH_DOMAIN}`; }

export async function loadSession(): Promise<Session | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  const session = data.session;
  if (!session) return null;
  return { login: String(session.user.user_metadata?.login ?? session.user.email?.split('@')[0] ?? ''), signedInAt: new Date().toISOString() };
}
export async function loadAccount(): Promise<Account | null> {
  const session = await loadSession();
  return session ? { login: session.login } : null;
}
export async function endSession(): Promise<void> { if (supabase) await supabase.auth.signOut(); }

export async function registerAccount(login: string, password: string): Promise<AuthResult> {
  if (!supabase) return { ok: false, error: 'Supabase не настроен. Заполни .env.' };
  const normalized = normalizeLogin(login);
  const loginError = validateLogin(normalized);
  if (loginError) return { ok: false, error: loginError };
  const passwordError = validatePassword(password);
  if (passwordError) return { ok: false, error: passwordError };
  const { data, error } = await supabase.auth.signUp({
    email: loginEmail(normalized), password,
    options: { data: { login: normalized } },
  });
  if (error) return { ok: false, error: error.message.includes('already registered') ? 'Этот логин уже занят. Попробуй войти.' : error.message };
  if (!data.session) return { ok: false, error: 'Регистрация создана, но Supabase не выдал сессию. Отключи Confirm email в настройках Supabase Auth и повтори вход.' };
  return { ok: true };
}

export async function signInWithLogin(login: string, password: string): Promise<AuthResult> {
  if (!supabase) return { ok: false, error: 'Supabase не настроен. Заполни .env.' };
  const normalized = normalizeLogin(login);
  const loginError = validateLogin(normalized);
  if (loginError) return { ok: false, error: loginError };
  const passwordError = validatePassword(password);
  if (passwordError) return { ok: false, error: passwordError };
  const { error } = await supabase.auth.signInWithPassword({ email: loginEmail(normalized), password });
  return error ? { ok: false, error: 'Неверный логин или пароль.' } : { ok: true };
}
