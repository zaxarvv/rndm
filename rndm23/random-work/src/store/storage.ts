import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_VERSION = 'v1';

export const StorageKeys = {
  profile: `random.${STORAGE_VERSION}.profile`,
  adventures: `random.${STORAGE_VERSION}.adventures`,
  visitedPlaces: `random.${STORAGE_VERSION}.visitedPlaces`,
  stats: `random.${STORAGE_VERSION}.stats`,
  /**
   * Аккаунт (логин + хэш пароля). Сознательно НЕ входит в clearStorage:
   * при выходе из аккаунта данные профиля стираются, а учётная запись
   * остаётся, чтобы можно было войти снова.
   */
  account: `random.${STORAGE_VERSION}.account`,
  /** Текущая сессия: «мы вошли». Стирается при выходе из аккаунта. */
  session: `random.${STORAGE_VERSION}.session`,
} as const;

/** Всё, что стирается при выходе из аккаунта, — кроме самой учётной записи. */
const CLEARABLE_KEYS = Object.values(StorageKeys).filter((key) => key !== StorageKeys.account);

export async function loadJSON<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export async function saveJSON(key: string, value: unknown): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ошибки записи не должны ронять UI: молча пропускаем.
  }
}

export async function removeJSON(key: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(key);
  } catch {
    // Как и запись, удаление не должно ронять UI.
  }
}

export async function clearStorage(): Promise<void> {
  try {
    await AsyncStorage.multiRemove(CLEARABLE_KEYS);
  } catch {
    // Ошибки очистки не должны ронять UI: молча пропускаем.
  }
}
