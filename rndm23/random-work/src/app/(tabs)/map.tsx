import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AdventureMap } from '@/components/adventure-map';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useLocation } from '@/hooks/use-location';
import { useApp } from '@/store/AppContext';
import { cleanTaskText } from '@/utils/display';
import { buildWalkingRoute } from '@/utils/2gis-routing';
import type { MapPoint } from '@/components/adventure-map.props';

function taskEmoji(title: string, description: string, index: number): string {
  const text = `${title} ${description}`.toLowerCase();
  if (/кафе|кофейн|кофе|ресторан/.test(text)) return '☕';
  if (/фото|сфотограф|сним/.test(text)) return '📸';
  if (/кубик|брос/.test(text)) return '🎲';
  if (/вопрос|ответ|расскажи/.test(text)) return '💬';
  if (/прогул|пройд|шаг/.test(text)) return '🚶';
  if (/кремл|музе|театр|собор|церк|памятник|усадьб/.test(text)) return '🏛️';
  if (/парк|сад|сквер|дерев|набережн/.test(text)) return '🌳';
  if (/мост|река|волг|ок/.test(text)) return '🌉';
  if (/площад|улиц|проспект/.test(text)) return '🏙️';
  const fallback = ['📍', '📸', '☕', '🎯', '🏛️', '🌳', '🎲', '⭐'];
  return fallback[index % fallback.length];
}

export default function MapScreen() {
  const theme = useTheme();
  const { adventures, visitedPlaces, activeRoute, selectRouteTask, resolveRouteTask } = useApp();
  const { state, error, current, start } = useLocation();

  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [recenterSignal, setRecenterSignal] = useState(0);
  const [roadRoute, setRoadRoute] = useState<MapPoint[]>([]);
  const [routeInfo, setRouteInfo] = useState<{ distanceMeters: number; durationSeconds: number } | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const lastRouteRequestRef = useRef<{ taskId: string; lat: number; lng: number; at: number } | null>(null);
  const routeInFlightRef = useRef(false);
  const routeCacheRef = useRef(new Map<string, Awaited<ReturnType<typeof buildWalkingRoute>>>());
  const lastAnyRouteRequestAtRef = useRef(0);

  useEffect(() => {
    void start();
  }, [start]);

  const handleTargetPress = useCallback((taskId: string) => {
    void selectRouteTask(taskId);
  }, [selectRouteTask]);

  const adventure = adventures.find((item) => item.status === 'active') ?? adventures[0];
  const targets = activeRoute.tasks
    .filter((task) => task.status !== 'completed' && typeof task.lat === 'number' && typeof task.lng === 'number')
    .map((task, index) => ({ id: task.id, lat: task.lat as number, lng: task.lng as number, emoji: taskEmoji(task.place_title, task.description, index) }));
  const selectedTask = activeRoute.tasks.find((task) => task.id === activeRoute.currentTaskId);
  useEffect(() => {
    if (!current || !selectedTask || typeof selectedTask.lat !== 'number' || typeof selectedTask.lng !== 'number') return;

    const origin = { lat: current.lat, lng: current.lng };
    const previous = lastRouteRequestRef.current;
    const taskChanged = previous?.taskId !== selectedTask.id;
    const elapsed = previous ? Date.now() - previous.at : Number.POSITIVE_INFINITY;
    const toRadians = (value: number) => (value * Math.PI) / 180;
    const dLat = toRadians(origin.lat - (previous?.lat ?? origin.lat));
    const dLng = toRadians(origin.lng - (previous?.lng ?? origin.lng));
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRadians(previous?.lat ?? origin.lat)) * Math.cos(toRadians(origin.lat)) * Math.sin(dLng / 2) ** 2;
    const movedMeters = 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    // Пока пользователь идёт, визуально убираем уже пройденную часть линии.
    if (roadRoute.length > 2) {
      let nearestIndex = 0;
      let nearestDistance = Number.POSITIVE_INFINITY;
      for (let index = 0; index < roadRoute.length; index += 1) {
        const point = roadRoute[index];
        const dLat = (point.lat - origin.lat) * 111_000;
        const dLng = (point.lng - origin.lng) * 111_000 * Math.cos(origin.lat * Math.PI / 180);
        const distance = Math.hypot(dLat, dLng);
        if (distance < nearestDistance) { nearestDistance = distance; nearestIndex = index; }
      }
      if (nearestDistance < 100 && nearestIndex > 0) {
        setRoadRoute((previousRoute) => previousRoute.slice(nearestIndex));
      }
    }

    // Перестраиваем маршрут только после заметного перемещения, а не на каждом GPS-обновлении.
    if (!taskChanged && (movedMeters < 100 || elapsed < 45_000)) return;
    if (routeInFlightRef.current) return;

    const destination = { lat: selectedTask.lat as number, lng: selectedTask.lng as number };
    // Кэшируем по точке назначения и округлённой позиции старта (~100 м),
    // чтобы повторное открытие той же точки не расходовало запрос API.
    const cacheKey = `${selectedTask.id}:${origin.lat.toFixed(3)}:${origin.lng.toFixed(3)}`;
    const cachedRoute = routeCacheRef.current.get(cacheKey);
    if (cachedRoute) {
      setRoadRoute(cachedRoute.points);
      setRouteInfo({ distanceMeters: cachedRoute.distanceMeters, durationSeconds: cachedRoute.durationSeconds });
      setRouteError(null);
      return;
    }

    let cancelled = false;
    let requestStarted = false;
    // Ограничиваем частоту обращений к 2ГИС даже при быстром переключении точек.
    const minimumRequestInterval = 15_000;
    const sinceLastRequest = Date.now() - lastAnyRouteRequestAtRef.current;
    const waitForThrottle = Math.max(0, minimumRequestInterval - sinceLastRequest);
    const timer = setTimeout(() => {
      requestStarted = true;
      routeInFlightRef.current = true;
      lastAnyRouteRequestAtRef.current = Date.now();
      lastRouteRequestRef.current = { taskId: selectedTask.id, ...origin, at: Date.now() };
      setRouteLoading(true);
      setRouteError(null);
      void buildWalkingRoute(origin, destination)
        .then((result) => {
          if (cancelled) return;
          routeCacheRef.current.set(cacheKey, result);
          setRoadRoute(result.points);
          setRouteInfo({ distanceMeters: result.distanceMeters, durationSeconds: result.durationSeconds });
        })
        .catch((reason: unknown) => {
          if (cancelled) return;
          const message = reason instanceof Error ? reason.message : 'Не удалось построить маршрут 2ГИС';
          setRouteError(message);
        })
        .finally(() => {
          routeInFlightRef.current = false;
          if (!cancelled) setRouteLoading(false);
        });
    }, Math.max(900, waitForThrottle));

    return () => {
      if (!requestStarted) { cancelled = true; clearTimeout(timer); }
    };
  }, [current?.lat, current?.lng, selectedTask?.id, selectedTask?.lat, selectedTask?.lng, routeLoading, roadRoute]);

  const markHere = async () => {
    if (!current || !selectedTask || saving || selectedTask.status === 'completed') return;
    setSaving(true);
    setActionError(null);
    try {
      await resolveRouteTask(selectedTask.id, 'completed');
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : 'Не удалось засчитать задание. Попробуй ещё раз.');
    } finally {
      setSaving(false);
    }
  };

  const locating = state === 'locating';

  return (
    <ThemedView style={styles.container}>
      <AdventureMap
        targets={targets}
        route={roadRoute}
        visited={visitedPlaces}
        user={current ? { ...current, heading: (current as typeof current & { heading?: number | null }).heading } : null}
        accent={theme.accent}
        recenterSignal={recenterSignal}
        onTargetPress={handleTargetPress}
        selectedTargetId={selectedTask?.id ?? null}
        isNavigating={Boolean(activeRoute.routeSet && selectedTask && selectedTask.status !== 'completed')}
      />

      <SafeAreaView
        pointerEvents="box-none"
        edges={['bottom']}
        style={styles.overlay}>
        <View style={styles.locateRow}>
          <Pressable
            onPress={() => setRecenterSignal((value) => value + 1)}
            disabled={!current && !selectedTask}
            accessibilityRole="button"
            accessibilityLabel={selectedTask ? 'Показать выбранное задание' : 'Показать моё местоположение'}
            style={({ pressed }) => [
              styles.locateButton,
              { backgroundColor: theme.accent },
              !current && !selectedTask && styles.disabled,
              pressed && styles.pressed,
            ]}>
            <ThemedText style={styles.locateLabel}>🧭</ThemedText>
          </Pressable>
        </View>

        <View style={styles.explanation}>
          {state === 'denied' ? (
            <ThemedView type="backgroundElement" style={styles.infoCard}>
              <ThemedText type="smallBold">Геопозиция выключена</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                Разреши доступ к геопозиции, чтобы видеть себя на карте.
              </ThemedText>
            </ThemedView>
          ) : (
            <ThemedView type="backgroundElement" style={styles.infoCard}>
              {selectedTask ? (
                <>
                  <ThemedText type="smallBold" themeColor="primary">{cleanTaskText(selectedTask.place_title)}</ThemedText>
                  {cleanTaskText(selectedTask.description) ? (
                    <ThemedText type="small">{cleanTaskText(selectedTask.description)}</ThemedText>
                  ) : null}
                  <ThemedText type="smallBold" themeColor="success">+25 XP за выполнение</ThemedText>
                </>
              ) : (
                <ThemedText type="smallBold">
                  {activeRoute.routeSet ? `Заданий: ${targets.length}` : adventure ? `Цели: ${targets.length}` : 'Нет активного набора'}
                </ThemedText>
              )}
              <ThemedText type="small" themeColor="textSecondary">
                Посещено мест: {visitedPlaces.length}
                {locating && !current ? ' · ждём твою позицию…' : ''}
              </ThemedText>
              {routeLoading && selectedTask && (
                <ThemedText type="small" themeColor="textSecondary">Строим пешеходный маршрут по улицам…</ThemedText>
              )}
              {routeInfo && (
                <ThemedText type="small" themeColor="textSecondary">Пешеходный маршрут 2ГИС: {(routeInfo.distanceMeters / 1000).toFixed(1)} км · {Math.max(1, Math.round(routeInfo.durationSeconds / 60))} мин</ThemedText>
              )}
              {routeError && current && selectedTask && (
                <ThemedText type="small" themeColor="danger">{routeError}</ThemedText>
              )}
              {actionError && (
                <ThemedText type="small" themeColor="danger">{actionError}</ThemedText>
              )}

              {!activeRoute.routeSet && !adventure && visitedPlaces.length === 0 && (
                <ThemedText type="small" themeColor="textSecondary">
                  Создай путешествие на главной, чтобы увидеть задания на карте.
                </ThemedText>
              )}

              {error && (
                <ThemedText type="small" themeColor="danger">
                  {error}
                </ThemedText>
              )}
            </ThemedView>
          )}
        </View>

        <Pressable
          onPress={markHere}
          disabled={!current || !selectedTask || saving || selectedTask.status === 'completed'}
          style={({ pressed }) => [
            styles.hereButton,
            { backgroundColor: theme.accent },
            (!current || !selectedTask || saving || selectedTask.status === 'completed') && styles.disabled,
            pressed && styles.pressed,
          ]}>
          <ThemedText style={styles.hereLabel}>{saving ? 'Засчитываем…' : 'Я здесь'}</ThemedText>
        </Pressable>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  overlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.two,
    gap: Spacing.two,
  },
  explanation: {
    alignItems: 'stretch',
  },
  locateRow: {
    alignItems: 'flex-end',
  },
  locateButton: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.25,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  locateLabel: {
    fontSize: 24,
    lineHeight: 28,
  },
  infoCard: {
    padding: Spacing.three,
    borderRadius: Spacing.four,
    gap: Spacing.one,
  },
  hereButton: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.three,
    borderRadius: Spacing.five,
  },
  hereLabel: {
    color: '#ffffff',
    fontSize: 17,
    fontWeight: 700,
  },
  pressed: {
    opacity: 0.85,
  },
  disabled: {
    opacity: 0.5,
  },
});