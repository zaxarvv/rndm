import type { Adventure, Profile, Stats, VisitedPlace } from '@/types';
import { isBackendConfigured, supabase } from '@/supabase/client';

export type SyncPayload = {
  profile: Profile;
  stats: Stats;
  visitedPlaces: VisitedPlace[];
  adventures: Adventure[];
};

/**
 * Id текущего вошедшего пользователя.
 * Анонимные сессии больше не создаём: вход обязателен, иначе их можно было бы
 * использовать, чтобы обойти экран авторизации.
 */
export async function getCurrentUserId(): Promise<string | null> {
  if (!supabase) return null;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user?.id ?? null;
}

/** Загружает облачный профиль, чтобы имя и настройки восстанавливались на другом устройстве. */
export async function fetchCloudProfile(): Promise<Profile | null> {
  if (!supabase) return null;
  const userId = await getCurrentUserId();
  if (!userId) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('name,emoji,created_at')
    .eq('id', userId)
    .maybeSingle();
  if (error || !data) return null;
  return {
    name: data.name,
    emoji: data.emoji,
    createdAt: data.created_at,
  };
}

/** Загружает посещённые места текущего пользователя из облака. */
export async function fetchCloudVisitedPlaces(): Promise<VisitedPlace[] | null> {
  if (!supabase) return null;
  const userId = await getCurrentUserId();
  if (!userId) return null;
  const { data, error } = await supabase
    .from('visited_places')
    .select('id,lat,lng,name,visited_at,adventure_id')
    .eq('user_id', userId)
    .order('visited_at', { ascending: false });
  if (error || !data) return null;
  return data.map((place) => ({
    id: String(place.id),
    lat: Number(place.lat),
    lng: Number(place.lng),
    name: place.name ?? undefined,
    visitedAt: place.visited_at,
    adventureId: place.adventure_id ?? undefined,
  }));
}

/** Загружает XP, статистику и открытые достижения при входе с другого устройства. */
export async function fetchCloudStats(): Promise<Stats | null> {
  if (!supabase) return null;
  const userId = await getCurrentUserId();
  if (!userId) return null;
  const { data, error } = await supabase
    .from('stats')
    .select('total_adventures,completed_adventures,total_distance_meters,total_places_visited,total_tasks_done,xp,achievements')
    .eq('user_id', userId)
    .maybeSingle();
  if (error || !data) return null;
  return {
    totalAdventures: data.total_adventures ?? 0,
    completedAdventures: data.completed_adventures ?? 0,
    totalDistanceMeters: data.total_distance_meters ?? 0,
    totalPlacesVisited: data.total_places_visited ?? 0,
    totalTasksDone: data.total_tasks_done ?? 0,
    xp: data.xp ?? 0,
    achievements: data.achievements ?? [],
  };
}

export async function pushState(payload: SyncPayload): Promise<boolean> {
  if (!supabase || !isBackendConfigured) return false;

  try {
    const userId = await getCurrentUserId();
    if (!userId) return false;

    const { profile, stats, visitedPlaces, adventures } = payload;

    const { error: profileError } = await supabase.from('profiles').upsert({
      id: userId,
      name: profile.name,
      emoji: profile.emoji,
      created_at: profile.createdAt,
    });
    if (profileError) throw profileError;

    const { error: statsError } = await supabase.from('stats').upsert({
      user_id: userId,
      total_adventures: stats.totalAdventures,
      completed_adventures: stats.completedAdventures,
      total_distance_meters: stats.totalDistanceMeters,
      total_places_visited: stats.totalPlacesVisited,
      total_tasks_done: stats.totalTasksDone,
      xp: stats.xp,
      achievements: stats.achievements,
      updated_at: new Date().toISOString(),
    });
    if (statsError) throw statsError;

    if (adventures.length > 0) {
      const { error } = await supabase.from('adventures').upsert(adventures.map((adventure) => ({
        id: adventure.id,
        user_id: userId,
        title: adventure.title,
        emoji: adventure.emoji,
        time_budget: adventure.timeBudget,
        scenario_id: adventure.scenarioId ?? null,
        status: adventure.status,
        created_at: adventure.createdAt,
        completed_at: adventure.completedAt ?? null,
        total_distance_meters: adventure.totalDistanceMeters,
        walked_distance_meters: adventure.walkedDistanceMeters ?? 0,
        tasks: JSON.stringify(adventure.tasks),
      })));
      if (error) throw error;
    }

    if (visitedPlaces.length > 0) {
      const { error } = await supabase.from('visited_places').upsert(visitedPlaces.map((place) => ({
        id: place.id,
        user_id: userId,
        lat: place.lat,
        lng: place.lng,
        name: place.name ?? null,
        visited_at: place.visitedAt,
        adventure_id: place.adventureId ?? null,
      })));
      if (error) throw error;
    }

    return true;
  } catch {
    return false;
  }
}