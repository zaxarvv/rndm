import { supabase } from '@/supabase/client';
import type { GeoPoint } from '@/types';
import { haversineMeters } from '@/utils/geo';

export type RouteTask = {
  id: string;
  set_id: string;
  place_title: string;
  description: string;
  lat: number | null;
  lng: number | null;
  needs_coord_check: boolean;
  sort_order: number;
  status: 'pending' | 'completed' | 'skipped';
  xp?: number;
};

export type RouteSet = {
  id: string;
  district_id: string;
  title: string;
  sort_order: number;
  district: { name: string };
  tasks: RouteTask[];
};

export type ActiveRoute = {
  routeSet: RouteSet | null;
  tasks: RouteTask[];
  currentTaskId: string | null;
};

export const EMPTY_ACTIVE_ROUTE: ActiveRoute = { routeSet: null, tasks: [], currentTaskId: null };

async function currentUserId(): Promise<string | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getUser();
  return error ? null : data.user?.id ?? null;
}

export async function fetchActiveRoute(): Promise<ActiveRoute> {
  if (!supabase) return EMPTY_ACTIVE_ROUTE;
  const userId = await currentUserId();
  if (!userId) return EMPTY_ACTIVE_ROUTE;
  const { data: session, error: sessionError } = await supabase
    .from('user_active_sessions')
    .select('active_set_id,current_task_id')
    .eq('user_id', userId)
    .maybeSingle();
  if (sessionError || !session?.active_set_id) return EMPTY_ACTIVE_ROUTE;

  const { data: set, error: setError } = await supabase
    .from('route_sets')
    .select('id,district_id,title,sort_order,districts(name),tasks(id,set_id,place_title,description,lat,lng,needs_coord_check,sort_order)')
    .eq('id', session.active_set_id)
    .single();
  if (setError || !set) return EMPTY_ACTIVE_ROUTE;

  const rawTasks = ((set as any).tasks ?? []) as Omit<RouteTask, 'status'>[];
  const taskIds = rawTasks.map((task) => task.id);
  const { data: progress } = taskIds.length
    ? await supabase.from('user_task_progress').select('task_id,status').eq('user_id', userId).in('task_id', taskIds)
    : { data: [] as { task_id: string; status: RouteTask['status'] }[] };
  const statusById = new Map((progress ?? []).map((item) => [item.task_id, item.status as RouteTask['status']]));
  const tasks = rawTasks.sort((a, b) => a.sort_order - b.sort_order).map((task) => ({
    ...task,
    status: statusById.get(task.id) ?? 'pending',
  }));
  const selectedTask = tasks.find((task) => task.id === session.current_task_id && (task.status === 'pending' || task.status === 'skipped'))
    ?? tasks.find((task) => task.status === 'pending' || task.status === 'skipped');
  return {
    routeSet: { ...set, district: Array.isArray((set as any).districts) ? (set as any).districts[0] : (set as any).districts, tasks } as RouteSet,
    tasks,
    currentTaskId: selectedTask?.id ?? null,
  };
}

export async function generateNearestRouteSet(origin: GeoPoint): Promise<ActiveRoute> {
  if (!supabase) throw new Error('Supabase не настроен. Заполни EXPO_PUBLIC_SUPABASE_URL и EXPO_PUBLIC_SUPABASE_ANON_KEY.');
  const userId = await currentUserId();
  if (!userId) throw new Error('Войди в аккаунт, чтобы создать набор заданий.');

  // Незавершённое путешествие всегда продолжается, а не заменяется новым.
  const active = await fetchActiveRoute();
  if (active.routeSet && active.tasks.some((task) => task.status !== 'completed')) {
    return active;
  }

  const { data: sets, error } = await supabase
    .from('route_sets')
    .select('id,district_id,title,sort_order,districts(name),tasks(id,set_id,place_title,description,lat,lng,needs_coord_check,sort_order)')
    .order('sort_order');
  if (error) throw error;
  if (!sets?.length) throw new Error('В базе пока нет наборов заданий. Сначала выполни seed_routes.sql.');

  // Прогресс завершённых пакетов сохраняется в user_task_progress.
  // Пакет считается пройденным только тогда, когда выполнены ВСЕ его задания.
  const allTaskIds = sets.flatMap((set: any) => (set.tasks ?? []).map((task: any) => task.id));
  const { data: progress, error: progressReadError } = await supabase
    .from('user_task_progress')
    .select('task_id,status')
    .eq('user_id', userId)
    .in('task_id', allTaskIds);
  if (progressReadError) throw progressReadError;
  const statusByTaskId = new Map((progress ?? []).map((item) => [item.task_id, item.status]));
  const availableSets = sets.filter((set: any) => {
    const tasks = set.tasks ?? [];
    return tasks.length > 0 && !tasks.every((task: any) => statusByTaskId.get(task.id) === 'completed');
  });
  if (!availableSets.length) {
    throw new Error('Ты уже прошёл все доступные путешествия! Новых пакетов пока нет.');
  }

  // Ближайшим считается пакет, до которого ближе всего хотя бы одна его точка.
  const ranked = availableSets.map((set: any) => {
    const tasks = (set.tasks ?? []) as Omit<RouteTask, 'status'>[];
    const distances = tasks
      .filter((task) => typeof task.lat === 'number' && typeof task.lng === 'number')
      .map((task) => haversineMeters(origin, { lat: task.lat!, lng: task.lng! }));
    return { set, score: distances.length ? Math.min(...distances) : Number.POSITIVE_INFINITY };
  }).filter((item) => Number.isFinite(item.score)).sort((a, b) => a.score - b.score);
  const chosen = ranked[0]?.set;
  if (!chosen) throw new Error('Не найдено ни одного доступного набора с координатами заданий.');

  const ordered = ((chosen.tasks ?? []) as Omit<RouteTask, 'status'>[]).sort((a, b) => a.sort_order - b.sort_order);
  const currentTaskId = ordered.find((task) => statusByTaskId.get(task.id) !== 'completed')?.id ?? null;
  const missingProgress = ordered
    .filter((task) => !statusByTaskId.has(task.id))
    .map((task) => ({ user_id: userId, task_id: task.id, status: 'pending', updated_at: new Date().toISOString() }));
  if (missingProgress.length) {
    const { error: insertError } = await supabase.from('user_task_progress').upsert(missingProgress, { onConflict: 'user_id,task_id', ignoreDuplicates: true });
    if (insertError) throw insertError;
  }
  const { error: sessionError } = await supabase.from('user_active_sessions').upsert({
    user_id: userId, active_set_id: chosen.id, current_task_id: currentTaskId, updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id' });
  if (sessionError) throw sessionError;

  const selectedTasks = ordered.map((task) => ({ ...task, status: (statusByTaskId.get(task.id) ?? 'pending') as RouteTask['status'] }));
  return {
    routeSet: {
      ...chosen,
      district: Array.isArray(chosen.districts) ? chosen.districts[0] : chosen.districts,
      tasks: selectedTasks,
    } as RouteSet,
    tasks: selectedTasks,
    currentTaskId,
  };
}

export async function selectCurrentRouteTask(taskId: string): Promise<void> {
  if (!supabase) return;
  const userId = await currentUserId();
  if (!userId) return;
  const { error } = await supabase.from('user_active_sessions').upsert({
    user_id: userId, current_task_id: taskId, updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id' });
  if (error) throw error;
}

export async function saveRouteTaskStatus(taskId: string, status: 'completed' | 'skipped'): Promise<void> {
  if (!supabase) throw new Error('Supabase не настроен.');
  const userId = await currentUserId();
  if (!userId) throw new Error('Нет активной сессии.');
  const { error } = await supabase.from('user_task_progress').upsert({
    user_id: userId, task_id: taskId, status, updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id,task_id' });
  if (error) throw error;
}

export async function persistCurrentTask(taskId: string | null): Promise<void> {
  if (!supabase) return;
  const userId = await currentUserId();
  if (!userId) return;
  const { error } = await supabase.from('user_active_sessions').upsert({
    user_id: userId, current_task_id: taskId, updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id' });
  if (error) throw error;
}
