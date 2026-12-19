import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { unlockAchievements } from '@/engine/achievements';
import { supabase } from '@/supabase/client';
import { restoreCloudProgress } from '@/supabase/progress';
import { fetchCloudProfile, pushState } from '@/supabase/sync';
import { EMPTY_ACTIVE_ROUTE, fetchActiveRoute, generateNearestRouteSet, persistCurrentTask, saveRouteTaskStatus, selectCurrentRouteTask, type ActiveRoute } from '@/supabase/routes';
import {
  loadSession,
  registerAccount,
  signInWithLogin,
  type AuthResult,
} from '@/store/account';
import {
  clearStorage,
  loadJSON,
  removeJSON,
  saveJSON,
  StorageKeys,
} from '@/store/storage';
import { defaultStats, type Adventure, type Profile, type Stats, type VisitedPlace } from '@/types';

export type SyncStatus = 'off' | 'syncing' | 'synced' | 'offline';

type AppState = {
  profile: Profile | null;
  adventures: Adventure[];
  visitedPlaces: VisitedPlace[];
  stats: Stats;
  isHydrated: boolean;
  /** Есть ли активная сессия Supabase: без неё не показываем приложение. */
  isAuthed: boolean;
  activeRoute: ActiveRoute;
};

type AppContextValue = AppState & {
  completeOnboarding: (input: { name: string; emoji: string }) => Promise<void>;
  addAdventure: (adventure: Adventure) => Promise<void>;
  completeTask: (adventureId: string, taskId: string) => Promise<void>;
  skipTask: (adventureId: string, taskId: string) => Promise<void>;
  skipAdventure: (adventureId: string) => Promise<void>;
  finishAdventure: (adventureId: string) => Promise<void>;
  addWalkedDistance: (adventureId: string, meters: number) => Promise<void>;
  addVisitedPlace: (place: VisitedPlace) => Promise<void>;
  logout: () => Promise<void>;
  /** Вход по логину и паролю: аккаунт живёт на устройстве. */
  signIn: (login: string, password: string) => Promise<AuthResult>;
  /** Регистрация нового аккаунта на устройстве. */
  register: (login: string, password: string) => Promise<AuthResult>;
  /** Стирает локальный аккаунт и все данные: чтобы начать с чистого листа. */
  resetAccount: () => Promise<void>;
  generateRoute: (origin: { lat: number; lng: number }) => Promise<ActiveRoute>;
  selectRouteTask: (taskId: string) => Promise<void>;
  resolveRouteTask: (taskId: string, status: 'completed' | 'skipped') => Promise<void>;
};

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>({
    profile: null,
    adventures: [],
    visitedPlaces: [],
    stats: defaultStats,
    isHydrated: false,
    isAuthed: false,
    activeRoute: EMPTY_ACTIVE_ROUTE,
  });
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('off');

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const [session, profile, adventures, visitedPlaces, stats] = await Promise.all([
        loadSession(),
        loadJSON<Profile>(StorageKeys.profile),
        loadJSON<Adventure[]>(StorageKeys.adventures),
        loadJSON<VisitedPlace[]>(StorageKeys.visitedPlaces),
        loadJSON<Stats>(StorageKeys.stats),
      ]);

      if (cancelled) return;
      let cloudProfile: Profile | null = null;
      if (session && !profile) cloudProfile = await fetchCloudProfile();
      const restoredProfile = profile ?? cloudProfile;
      let restoredStats: Stats = { ...defaultStats, ...(stats ?? {}) };
      let restoredVisitedPlaces: VisitedPlace[] = visitedPlaces ?? [];
      if (session) {
        // Прогресс заданий хранится в БД: восстанавливаем статистику и отметки мест из неё.
        const restored = await restoreCloudProgress({
          stats: restoredStats,
          visitedPlaces: restoredVisitedPlaces,
          adventures: adventures ?? [],
        });
        restoredStats = restored.stats;
        restoredVisitedPlaces = restored.visitedPlaces;
        await Promise.all([
          saveJSON(StorageKeys.visitedPlaces, restoredVisitedPlaces),
          saveJSON(StorageKeys.stats, restoredStats),
        ]);
      }
      const activeRoute = session ? await fetchActiveRoute() : EMPTY_ACTIVE_ROUTE;
      if (cancelled) return;

      setState({
        profile: restoredProfile,
        adventures: adventures ?? [],
        visitedPlaces: restoredVisitedPlaces,
        stats: restoredStats,
        isAuthed: Boolean(session),
        activeRoute,
        isHydrated: true,
      });
      if (session) setSyncStatus('synced');
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!state.isHydrated) return;
    const timeout = setTimeout(() => {
      void saveJSON(StorageKeys.adventures, state.adventures);
    }, 500);
    return () => clearTimeout(timeout);
  }, [state.adventures, state.isHydrated]);

  useEffect(() => {
    if (!state.isHydrated) return;
    const timeout = setTimeout(() => {
      void saveJSON(StorageKeys.stats, state.stats);
    }, 500);
    return () => clearTimeout(timeout);
  }, [state.stats, state.isHydrated]);

  const completionLocks = useRef(new Set<string>());
  const skipNextAutoSyncRef = useRef(false);

  const withProfile = state.profile;

  useEffect(() => {
    if (!state.isHydrated || syncStatus !== 'synced' || !withProfile) return;
    if (skipNextAutoSyncRef.current) {
      skipNextAutoSyncRef.current = false;
      return;
    }
    const timeout = setTimeout(() => {
      void pushState({
        profile: withProfile,
        stats: state.stats,
        visitedPlaces: state.visitedPlaces,
        adventures: state.adventures,
      }).then((ok) => {
        if (!ok) setSyncStatus('offline');
      });
    }, 2000);
    return () => clearTimeout(timeout);
  }, [
    withProfile,
    state.adventures,
    state.stats,
    state.visitedPlaces,
    state.isHydrated,
    syncStatus,
  ]);

  const updateStats = (patch: (prev: Stats) => Stats) => {
    setState((prev) => {
      const stats = unlockAchievements(patch(prev.stats), prev.adventures);
      return { ...prev, stats };
    });
  };

  const value = useMemo<AppContextValue>(() => {
    return {
      ...state,
      completeOnboarding: async ({ name, emoji }) => {
        const profile: Profile = {
          name: name.trim(),
          emoji,
          createdAt: new Date().toISOString(),
        };

        if (supabase) {
          const { data: authData } = await supabase.auth.getUser();
          const login = String(authData.user?.user_metadata?.login ?? authData.user?.email?.split('@')[0] ?? 'user');
          const { error } = await supabase.rpc('upsert_app_user', { p_login: login, p_display_name: profile.name });
          if (error) throw error;
          const { error: profileError } = await supabase.from('profiles').upsert({ id: authData.user?.id, name: profile.name, emoji, created_at: profile.createdAt });
          if (profileError) throw profileError;
        }
        await Promise.all([
          saveJSON(StorageKeys.profile, profile),
          saveJSON(StorageKeys.stats, defaultStats),
        ]);

        setState((prev) => ({ ...prev, profile, stats: defaultStats }));
      },
      addAdventure: async (adventure) => {
        await saveJSON(StorageKeys.adventures, [adventure, ...state.adventures]);
        setState((prev) => ({
          ...prev,
          adventures: [adventure, ...prev.adventures],
        }));
        updateStats((prev) => ({
          ...prev,
          totalAdventures: prev.totalAdventures + 1,
        }));
      },
      completeTask: async (adventureId, taskId) => {
        const currentAdventure = state.adventures.find((item) => item.id === adventureId);
        const currentTask = currentAdventure?.tasks.find((item) => item.id === taskId);
        // Повторное нажатие на уже выполненное задание не должно начислять XP ещё раз.
        const lockKey = `adventure:${adventureId}:${taskId}`;
        if (!currentTask || currentTask.status !== 'pending' || completionLocks.current.has(lockKey)) return;
        completionLocks.current.add(lockKey);

        try {
          const now = new Date().toISOString();
          const next = state.adventures.map((adventure) =>
          adventure.id !== adventureId
            ? adventure
            : {
                ...adventure,
                tasks: adventure.tasks.map((item) =>
                  item.id !== taskId
                    ? item
                    : { ...item, status: 'done' as const, doneAt: now },
                ),
              },
        );
          const nextStats = unlockAchievements(
            {
              ...state.stats,
              totalTasksDone: state.stats.totalTasksDone + 1,
              xp: state.stats.xp + 25,
            },
            next,
          );
          await Promise.all([
            saveJSON(StorageKeys.adventures, next),
            saveJSON(StorageKeys.stats, nextStats),
          ]);
          setState((prev) => ({ ...prev, adventures: next, stats: nextStats }));
        } finally {
          completionLocks.current.delete(lockKey);
        }
      },
      skipTask: async (adventureId, taskId) => {
        const next = state.adventures.map((adventure) =>
          adventure.id !== adventureId
            ? adventure
            : {
                ...adventure,
                tasks: adventure.tasks.map((item) =>
                  item.id !== taskId ? item : { ...item, status: 'skipped' as const },
                ),
              },
        );
        await saveJSON(StorageKeys.adventures, next);
        setState((prev) => ({ ...prev, adventures: next }));
      },
      skipAdventure: async (adventureId) => {
        const next = state.adventures.map((adventure) =>
          adventure.id !== adventureId
            ? adventure
            : { ...adventure, status: 'skipped' as const },
        );
        await saveJSON(StorageKeys.adventures, next);
        setState((prev) => ({ ...prev, adventures: next }));
      },
      finishAdventure: async (adventureId) => {
        const current = state.adventures.find((item) => item.id === adventureId);
        // Завершение одного приключения учитывается только один раз.
        if (!current || current.status === 'completed') return;

        const now = new Date().toISOString();
        const next = state.adventures.map((adventure) =>
          adventure.id !== adventureId
            ? adventure
            : { ...adventure, status: 'completed' as const, completedAt: now },
        );
        const nextStats = unlockAchievements(
          {
            ...state.stats,
            completedAdventures: state.stats.completedAdventures + 1,
            totalDistanceMeters: state.stats.totalDistanceMeters + (current.walkedDistanceMeters ?? 0),
          },
          next,
        );
        await Promise.all([
          saveJSON(StorageKeys.adventures, next),
          saveJSON(StorageKeys.stats, nextStats),
        ]);
        setState((prev) => ({ ...prev, adventures: next, stats: nextStats }));
      },
      addWalkedDistance: async (adventureId, meters) => {
        setState((prev) => ({
          ...prev,
          adventures: prev.adventures.map((adventure) =>
            adventure.id !== adventureId
              ? adventure
              : {
                  ...adventure,
                  walkedDistanceMeters:
                    (adventure.walkedDistanceMeters ?? 0) + meters,
                },
          ),
        }));
      },
      addVisitedPlace: async (place) => {
        const next = [place, ...state.visitedPlaces];
        await saveJSON(StorageKeys.visitedPlaces, next);
        setState((prev) => ({ ...prev, visitedPlaces: next }));
        updateStats((prev) => ({
          ...prev,
          totalPlacesVisited: prev.totalPlacesVisited + 1,
        }));
      },
      logout: async () => {
        if (supabase) {
          try {
            await supabase.auth.signOut();
          } catch {
            // Выход из облачной сессии не должен блокировать сброс локальных данных.
          }
        }
        setSyncStatus('off');
        setState({
          profile: null,
          adventures: [],
          visitedPlaces: [],
          stats: defaultStats,
          isHydrated: true,
          isAuthed: false,
          activeRoute: EMPTY_ACTIVE_ROUTE,
        });
        await clearStorage();
      },
      signIn: async (login, password) => {
        const result = await signInWithLogin(login, password);
        if (result.ok) {
          const [activeRoute, cloudProfile] = await Promise.all([fetchActiveRoute(), fetchCloudProfile()]);
          const restored = await restoreCloudProgress({
            stats: state.stats,
            visitedPlaces: state.visitedPlaces,
            adventures: state.adventures,
          });
          await Promise.all([
            saveJSON(StorageKeys.visitedPlaces, restored.visitedPlaces),
            saveJSON(StorageKeys.stats, restored.stats),
            ...(cloudProfile ? [saveJSON(StorageKeys.profile, cloudProfile)] : []),
          ]);
          setState((prev) => ({
            ...prev,
            isAuthed: true,
            activeRoute,
            profile: cloudProfile ?? prev.profile,
            stats: restored.stats,
            visitedPlaces: restored.visitedPlaces,
          }));
          setSyncStatus('synced');
        }
        return result;
      },
      register: async (login, password) => {
        const result = await registerAccount(login, password);
        if (result.ok) {
          setState((prev) => ({ ...prev, isAuthed: true, activeRoute: EMPTY_ACTIVE_ROUTE }));
          setSyncStatus('synced');
        }
        return result;
      },
      resetAccount: async () => {
        if (supabase) await supabase.auth.signOut();
        await removeJSON(StorageKeys.account);
        await clearStorage();
        setSyncStatus('off');
        setState({
          profile: null,
          adventures: [],
          visitedPlaces: [],
          stats: defaultStats,
          isHydrated: true,
          isAuthed: false,
          activeRoute: EMPTY_ACTIVE_ROUTE,
        });
      },
      generateRoute: async (origin) => {
        const activeRoute = await generateNearestRouteSet(origin);
        setState((prev) => ({ ...prev, activeRoute }));
        return activeRoute;
      },
      selectRouteTask: async (taskId) => {
        await selectCurrentRouteTask(taskId);
        setState((prev) => ({ ...prev, activeRoute: { ...prev.activeRoute, currentTaskId: taskId } }));
      },
      resolveRouteTask: async (taskId, status) => {
        const previousTask = state.activeRoute.tasks.find((task) => task.id === taskId);
        // Не даём повторно завершить задание и получить за него XP второй раз.
        const lockKey = `route:${taskId}`;
        if (!previousTask || previousTask.status === 'completed' || completionLocks.current.has(lockKey)) return;
        completionLocks.current.add(lockKey);

        try {
          await saveRouteTaskStatus(taskId, status);
          const tasks = state.activeRoute.tasks.map((task) =>
          task.id === taskId ? { ...task, status } : task,
        );
          const currentTaskId = tasks.find((task) => task.status === 'pending' || task.status === 'skipped')?.id ?? null;
          await persistCurrentTask(currentTaskId);

          const routeCompleted = tasks.length > 0 && tasks.every((task) => task.status === 'completed');
          const routeJustCompleted = status === 'completed' && routeCompleted;
          const isNewVisitedPlace = status === 'completed'
            && typeof previousTask.lat === 'number'
            && typeof previousTask.lng === 'number'
            && !state.visitedPlaces.some((place) => place.id === `route-task:${taskId}`);
          const nextVisitedPlaces = isNewVisitedPlace
            ? [{
                id: `route-task:${taskId}`,
                lat: previousTask.lat as number,
                lng: previousTask.lng as number,
                name: previousTask.place_title,
                visitedAt: new Date().toISOString(),
                adventureId: state.activeRoute.routeSet?.id,
              }, ...state.visitedPlaces]
            : state.visitedPlaces;
          const nextStats = status === 'completed'
            ? unlockAchievements(
                {
                  ...state.stats,
                  xp: state.stats.xp + 25,
                  totalTasksDone: state.stats.totalTasksDone + 1,
                  totalPlacesVisited: state.stats.totalPlacesVisited + (isNewVisitedPlace ? 1 : 0),
                  completedAdventures: state.stats.completedAdventures + (routeJustCompleted ? 1 : 0),
                },
                state.adventures,
                routeJustCompleted,
              )
            : state.stats;

          await Promise.all([
            saveJSON(StorageKeys.stats, nextStats),
            ...(isNewVisitedPlace ? [saveJSON(StorageKeys.visitedPlaces, nextVisitedPlaces)] : []),
          ]);
          // Сразу сохраняем статистику и посещённые места в БД, не дожидаясь отложенной синхронизации.
          if (status === 'completed' && state.profile) {
            void pushState({
              profile: state.profile,
              stats: nextStats,
              visitedPlaces: nextVisitedPlaces,
              adventures: state.adventures,
            });
          }
          setState((prev) => ({
            ...prev,
            stats: nextStats,
            visitedPlaces: nextVisitedPlaces,
            activeRoute: {
              ...prev.activeRoute,
              tasks,
              currentTaskId,
              routeSet: prev.activeRoute.routeSet ? { ...prev.activeRoute.routeSet, tasks } : null,
            },
          }));
        } finally {
          completionLocks.current.delete(lockKey);
        }
      },
    };
  }, [state]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp должен вызываться внутри AppProvider');
  }
  return ctx;
}