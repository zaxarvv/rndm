import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

export const isBackendConfigured = Boolean(url && anonKey);

/**
 * Хранилище сессии Supabase.
 * На нативных платформах нужен AsyncStorage, иначе вход не переживает перезапуск.
 * На вебе его отдаём на откуп самому supabase-js: там он возьмёт localStorage
 * в браузере, а при серверном рендеринге (SSR) — память. AsyncStorage же в вебе
 * лезет в `window` и роняет `expo start` с "window is not defined".
 */
const authStorage = Platform.OS === 'web' ? undefined : AsyncStorage;

export const supabase = isBackendConfigured && url && anonKey
  ? createClient(url, anonKey, {
      auth: {
        storage: authStorage,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    })
  : null;
