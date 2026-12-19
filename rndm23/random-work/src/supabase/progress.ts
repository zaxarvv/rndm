import { unlockAchievements } from '@/engine/achievements';
import { supabase } from '@/supabase/client';
import { fetchCloudStats, fetchCloudVisitedPlaces, getCurrentUserId } from '@/supabase/sync';
import type { Adventure, Stats, VisitedPlace } from '@/types';

const XP_PER_ROUTE_TASK = 25;

type ProgressRow = {
  task_id: string;
  status: string;
  updated_at: string;
  tasks:
    | { id: string; set_id: string; place_title: string; lat: number | null; lng: number | null }
    | { id: string; set_id: string; place_title: string; lat: number | null; lng: number | null }[]
    | null;
};

export type RouteProgressSummary = {
  visitedPlaces: VisitedPlace[];
  completedTasks: number;
  completedSets: number;
  startedSets: number;
};

/**
 * Считает прогресс прямо из таблицы user_task_progress.
 * Это главный источник правды: статус каждого задания пишется в БД в момент выполнения,
 * поэтому после повторного входа счётчики и отметки на карте восстанавливаются полностью.
 */
export async function fetchRouteProgressSummary(): Promise<RouteProgressSummary | null> {
  if (!supabase) return null;
  const userId = await getCurrentUserId();
  if (!userId) return null;

  const { data, error } = await supabase
    .from('user_task_progress')
    .select('task_id,status,updated_at,tasks(id,set_id,place_title,lat,lng)')
    .eq('user_id', userId);
  if (error || !data) return null;

  const rows = data as unknown as ProgressRow[];
  const visitedPlaces: VisitedPlace[] = [];
  const completedBySet = new Map<string, Set<string>>();
  const startedSetIds = new Set<string>();

  for (const row of rows) {
    const task = Array.isArray(row.tasks) ? row.tasks[0] : row.tasks;
    if (!task) continue;
    startedSetIds.add(task.set_id);
    if (row.status !== 'completed') continue;

    if (!completedBySet.has(task.set_id)) completedBySet.set(task.set_id, new Set());
    completedBySet.get(task.set_id)!.add(task.id);

    if (typeof task.lat === 'number' && typeof task.lng === 'number') {
      visitedPlaces.push({
        id: `route-task:${task.id}`,
        lat: task.lat,
        lng: task.lng,
        name: task.place_title,
        visitedAt: row.updated_at,
        adventureId: task.set_id,
      });
    }
  }

  let completedSets = 0;
  if (startedSetIds.size > 0) {
    const { data: sets } = await supabase
      .from('route_sets')
      .select('id,tasks(id)')
      .in('id', Array.from(startedSetIds));
    for (const set of (sets ?? []) as { id: string; tasks: { id: string }[] | null }[]) {
      const total = set.tasks?.length ?? 0;
      if (total > 0 && (completedBySet.get(set.id)?.size ?? 0) >= total) completedSets += 1;
    }
  }

  const completedTasks = Array.from(completedBySet.values()).reduce((sum, ids) => sum + ids.size, 0);
  return { visitedPlaces, completedTasks, completedSets, startedSets: startedSetIds.size };
}

function maxStats(a: Stats, b: Stats): Stats {
  return {
    totalAdventures: Math.max(a.totalAdventures, b.totalAdventures),
    completedAdventures: Math.max(a.completedAdventures, b.completedAdventures),
    totalDistanceMeters: Math.max(a.totalDistanceMeters, b.totalDistanceMeters),
    totalPlacesVisited: Math.max(a.totalPlacesVisited, b.totalPlacesVisited),
    totalTasksDone: Math.max(a.totalTasksDone, b.totalTasksDone),
    xp: Math.max(a.xp, b.xp),
    achievements: Array.from(new Set([...a.achievements, ...b.achievements])),
  };
}

function mergeVisited(...lists: (VisitedPlace[] | null | undefined)[]): VisitedPlace[] {
  const byId = new Map<string, VisitedPlace>();
  for (const list of lists) {
    for (const place of list ?? []) {
      if (!byId.has(place.id)) byId.set(place.id, place);
    }
  }
  return Array.from(byId.values()).sort((x, y) => (x.visitedAt < y.visitedAt ? 1 : -1));
}

/**
 * Собирает итоговые статистику и посещённые места из локального состояния и БД.
 * Берём максимум по каждому счётчику и объединяем места по id: ничего не теряется и не дублируется.
 */
export async function restoreCloudProgress(local: {
  stats: Stats;
  visitedPlaces: VisitedPlace[];
  adventures: Adventure[];
}): Promise<{ stats: Stats; visitedPlaces: VisitedPlace[] }> {
  const [cloudStats, cloudVisited, summary] = await Promise.all([
    fetchCloudStats(),
    fetchCloudVisitedPlaces(),
    fetchRouteProgressSummary(),
  ]);

  const visitedPlaces = mergeVisited(cloudVisited, summary?.visitedPlaces, local.visitedPlaces);

  let stats = cloudStats ? maxStats(local.stats, cloudStats) : local.stats;
  if (summary) {
    stats = maxStats(stats, {
      totalAdventures: summary.startedSets,
      completedAdventures: summary.completedSets,
      totalDistanceMeters: 0,
      totalPlacesVisited: summary.visitedPlaces.length,
      totalTasksDone: summary.completedTasks,
      xp: summary.completedTasks * XP_PER_ROUTE_TASK,
      achievements: [],
    });
  }
  stats = maxStats(stats, { ...stats, totalPlacesVisited: visitedPlaces.length });

  return { stats: unlockAchievements(stats, local.adventures), visitedPlaces };
}
