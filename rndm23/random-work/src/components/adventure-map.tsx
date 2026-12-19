import {
  type ComponentProps,
  type ForwardRefExoticComponent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  DHtmlMarker,
  DMarker,
  DMap,
  DPolyline,
  type DMapRef,
} from 'react-native-2gis-mapgl';

import {
  type AdventureMapProps,
  type AdventureTarget,
  type MapPoint,
  type VisitedMapPoint,
} from '@/components/adventure-map.props';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { haversineMeters } from '@/utils/geo';

const MAP_KEY = process.env.EXPO_PUBLIC_2GIS_MAPGL_KEY ?? '';

const DEFAULT_CENTER: [number, number] = [43.9900, 56.3260];
const DEFAULT_ZOOM = 12;
const USER_ZOOM = 15;
const TASK_ZOOM = 16;
const FLY_OPTIONS = { animate: true, duration: 800, noMoveStart: true };
const USER_DOT_COLOR = '#2F6BFF';
const VISITED_DOT_COLOR = '#9A9CB0';

const FOLLOW_MOVE_METERS = 50;
const NEARBY_TARGETS_METERS = 3500;
const PROGRAMMATIC_MOVE_GRACE_MS = 1800;

const VIEW_PADDING = { top: 90, bottom: 160, left: 50, right: 50 };

type Camera = { center: [number, number]; zoom: number };
type Bounds = { southWest: [number, number]; northEast: [number, number] };

type MapErrorEvent = { type?: string };

type DMapWithExtras = ForwardRefExoticComponent<
  ComponentProps<typeof DMap> & { onError?: (event: MapErrorEvent) => void }
>;

const DMapWithError = DMap as unknown as DMapWithExtras;

const HIDE_KEY_OVERLAY_JS = `
(function () {
  var message = 'MapGL key is invalid';
  var kill = function () {
    var nodes = document.querySelectorAll('div');
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      if (node.childElementCount !== 0) continue;
      if (!node.textContent || node.textContent.indexOf(message) === -1) continue;
      var victim = node;
      var parent = victim.parentNode;
      while (
        parent &&
        parent.id !== 'map' &&
        parent.childElementCount === 1 &&
        parent.textContent &&
        parent.textContent.indexOf(message) !== -1
      ) {
        victim = parent;
        parent = victim.parentNode;
      }
      if (victim.parentNode) victim.parentNode.removeChild(victim);
    }
  };
  kill();
  new MutationObserver(kill).observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
})();
`;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function zoomForSpan(span: number): number {
  return clamp(Math.log2(547 / Math.max(span, 0.0005)), 3, 18);
}

function boundsOf(points: MapPoint[]): Bounds {
  const lats = points.map((point) => point.lat);
  const lngs = points.map((point) => point.lng);
  return {
    southWest: [Math.min(...lngs), Math.min(...lats)],
    northEast: [Math.max(...lngs), Math.max(...lats)],
  };
}

function cameraFor(user: MapPoint | null, targets: MapPoint[]): Camera {
  if (user) {
    return { center: [user.lng, user.lat], zoom: USER_ZOOM };
  }

  if (targets.length === 0) {
    return { center: DEFAULT_CENTER, zoom: DEFAULT_ZOOM };
  }

  const { southWest, northEast } = boundsOf(targets);
  const span = Math.max(
    northEast[0] - southWest[0],
    northEast[1] - southWest[1],
  ) * 1.6;

  return {
    center: [
      (southWest[0] + northEast[0]) / 2,
      (southWest[1] + northEast[1]) / 2,
    ],
    zoom: zoomForSpan(span),
  };
}

function dotHtml(color: string, size: number): string {
  return (
    `<div style="width:${size}px;height:${size}px;` +
    'border-radius:50%;box-sizing:border-box;' +
    `background:${color};border:2.5px solid #ffffff;` +
    'box-shadow:0 1px 4px rgba(0,0,0,.45);"></div>'
  );
}

function userArrowHtml(heading?: number | null): string {
  const rotation = Number.isFinite(heading) ? Number(heading) : 0;
  return `<div style="width:34px;height:34px;display:flex;align-items:center;justify-content:center;transform:rotate(${rotation}deg);filter:drop-shadow(0 1px 3px rgba(0,0,0,.45))"><svg width="32" height="32" viewBox="0 0 32 32"><circle cx="16" cy="16" r="14" fill="#2F6BFF" stroke="white" stroke-width="2"/><path d="M16 4 L23 23 L16 19 L9 23 Z" fill="white"/></svg></div>`;
}

function targetIcon(color: string, emoji: string, selected: boolean): string {
  const width = selected ? 52 : 42;
  const height = selected ? 62 : 50;
  const fontSize = selected ? 20 : 17;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 42 50"><path d="M21 1C9.95 1 1 9.95 1 21c0 12 20 28 20 28s20-16 20-28C41 9.95 32.05 1 21 1Z" fill="${color}" stroke="${selected ? '#2F80FF' : '#fff'}" stroke-width="${selected ? 1.5 : 2}"/><text x="21" y="21" text-anchor="middle" dominant-baseline="central" font-size="${fontSize}">${emoji || '📍'}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}


export function AdventureMap({
  targets,
  route,
  visited,
  user,
  accent,
  recenterSignal,
  onTargetPress,
  selectedTargetId,
  isNavigating = false,
}: AdventureMapProps) {
  const scheme = useColorScheme();
  const mapRef = useRef<DMapRef>(null);
  const [mapError, setMapError] = useState(false);
  const [keyRejected, setKeyRejected] = useState(false);

  const mapReadyRef = useRef(false);
  const userPannedRef = useRef(false);
  const lastCenterRef = useRef<MapPoint | null>(null);
  const appliedTargetsKeyRef = useRef<string | null>(null);
  const programmaticMoveUntilRef = useRef(0);
  const userRef = useRef(user);
  const targetsRef = useRef(targets);
  const selectedTargetIdRef = useRef<string | null>(selectedTargetId ?? null);
  const handledRecenterRef = useRef(0);

  const targetsKey = JSON.stringify(targets);
  const routeKey = JSON.stringify(route);
  const visitedKey = JSON.stringify(visited);

  const stableTargets = useMemo(
    () => JSON.parse(targetsKey) as AdventureTarget[],
    [targetsKey],
  );
  const stableRoute = useMemo(
    () => JSON.parse(routeKey) as MapPoint[],
    [routeKey],
  );
  const stableVisited = useMemo(
    () => JSON.parse(visitedKey) as VisitedMapPoint[],
    [visitedKey],
  );

  const [initialCamera] = useState<Camera>(() => cameraFor(user, targets));

  const options = useMemo(
    () => ({
      key: MAP_KEY,
      center: initialCamera.center,
      zoom: initialCamera.zoom,
      lang: 'ru',
      style: scheme === 'dark' ? ('dark' as const) : ('light' as const),
      zoomControl: false,
      trafficControl: false,
      copyright: 'bottomRight' as const,
    }),
    [initialCamera, scheme],
  );

  const fitTargets = useCallback((key: string) => {
    if (!mapReadyRef.current) return;
    appliedTargetsKeyRef.current = key;
    const points = targetsRef.current;
    if (points.length === 0) return;
    programmaticMoveUntilRef.current = Date.now() + PROGRAMMATIC_MOVE_GRACE_MS;
    mapRef.current?.fitBounds(boundsOf(points), {
      padding: VIEW_PADDING,
      animation: { duration: 600 },
    });
  }, []);

  const syncCamera = useCallback(
    (force = false) => {
      if (!mapReadyRef.current || (!force && userPannedRef.current)) return;

      const current = userRef.current;
      const points = targetsRef.current;
      const targetsChanged = appliedTargetsKeyRef.current !== targetsKey;

      if (!current) {
        if (targetsChanged) fitTargets(targetsKey);
        return;
      }

      const last = lastCenterRef.current;
      const moved =
        !last || haversineMeters(last, current) >= FOLLOW_MOVE_METERS;
      if (!force && !moved && !targetsChanged) return;

      programmaticMoveUntilRef.current =
        Date.now() + PROGRAMMATIC_MOVE_GRACE_MS;
      lastCenterRef.current = { lat: current.lat, lng: current.lng };
      appliedTargetsKeyRef.current = targetsKey;

      const farthestMeters = points.reduce(
        (max, point) => Math.max(max, haversineMeters(current, point)),
        0,
      );

      if (points.length > 0 && farthestMeters <= NEARBY_TARGETS_METERS) {
        mapRef.current?.fitBounds(boundsOf([...points, current]), {
          padding: VIEW_PADDING,
          maxZoom: USER_ZOOM,
          animation: { duration: 700 },
        });
        return;
      }

      mapRef.current?.flyTo(
        { lat: current.lat, lng: current.lng },
        USER_ZOOM,
        { animate: true, duration: 800, noMoveStart: true },
      );
    },
    [fitTargets, targetsKey],
  );

  const handleInit = useCallback(() => {
    mapReadyRef.current = true;
    syncCamera();
  }, [syncCamera]);

  const handleMoveStart = useCallback((event?: { isUser?: boolean }) => {
    if (Date.now() < programmaticMoveUntilRef.current) return;
    if (event?.isUser === false) return;
    userPannedRef.current = true;
  }, []);

  const handleMapError = useCallback((event: MapErrorEvent) => {
    if (event?.type === 'invalidtilekey') setKeyRejected(true);
  }, []);

  useEffect(() => {
    userRef.current = user;
    syncCamera();
  }, [user, syncCamera]);

  useEffect(() => {
    targetsRef.current = targets;
    syncCamera();
  }, [targets, targetsKey, syncCamera]);

  useEffect(() => {
    selectedTargetIdRef.current = selectedTargetId ?? null;
  }, [selectedTargetId]);

  useEffect(() => {
    // Реагируем только на новое нажатие кнопки, а не на пересоздание syncCamera.
    if (!recenterSignal || handledRecenterRef.current === recenterSignal) return;
    if (!mapReadyRef.current) return;
    handledRecenterRef.current = recenterSignal;

    const selected = selectedTargetIdRef.current
      ? targetsRef.current.find((target) => target.id === selectedTargetIdRef.current)
      : undefined;
    const current = userRef.current;
    programmaticMoveUntilRef.current = Date.now() + PROGRAMMATIC_MOVE_GRACE_MS;

    if (selected) {
      // Есть выбранное задание: возвращаемся к нему и не уводим камеру обратно к пользователю.
      userPannedRef.current = true;
      mapRef.current?.flyTo({ lat: selected.lat, lng: selected.lng }, TASK_ZOOM, FLY_OPTIONS);
      return;
    }

    userPannedRef.current = false;
    if (current) {
      lastCenterRef.current = { lat: current.lat, lng: current.lng };
      mapRef.current?.flyTo({ lat: current.lat, lng: current.lng }, USER_ZOOM, FLY_OPTIONS);
      return;
    }
    syncCamera(true);
  }, [recenterSignal, syncCamera]);

  if (!MAP_KEY) {
    return (
      <ThemedView style={styles.fallback}>
        <ThemedText type="smallBold">Карта 2ГИС не настроена</ThemedText>
        <ThemedText type="small" themeColor="textSecondary" style={styles.hint}>
          Добавь EXPO_PUBLIC_2GIS_MAPGL_KEY в .env (ключ выдаётся на
          dev.2gis.com) и перезапусти сервер через npx expo start -c.
        </ThemedText>
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <DMapWithError
        ref={mapRef}
        style={styles.map}
        options={options}
        fadeInOnInit={false}
        injectJS={HIDE_KEY_OVERLAY_JS}
        onInit={handleInit}
        onMoveStart={handleMoveStart}
        onError={handleMapError}
        onWebViewError={() => setMapError(true)}>
        {stableRoute.length >= 2 && (
          <DPolyline
            uniqueId="adventure-route"
            options={{
              coordinates: stableRoute.map((point) => [
                point.lng,
                point.lat,
              ]),
              color: accent,
              width: 4,
              interactive: false,
            }}
          />
        )}

        {stableTargets.map((target) => (
          <DMarker
            key={target.id}
            uniqueId={`target-${target.id}`}
            options={{
              coordinates: [target.lng, target.lat],
              icon: targetIcon(accent, target.emoji, target.id === selectedTargetId),
              size: target.id === selectedTargetId ? [52, 62] : [42, 50],
              anchor: target.id === selectedTargetId ? [26, 61] : [21, 49],
              zIndex: target.id === selectedTargetId ? 30 : 20,
            }}
            onPress={() => onTargetPress?.(target.id)}
          />
        ))}

        {stableVisited.map((place) => (
          <DHtmlMarker
            key={place.id}
            uniqueId={`visited-${place.id}`}
            options={{
              coordinates: [place.lng, place.lat],
              html: dotHtml(VISITED_DOT_COLOR, 14),
              anchor: [7, 7],
              zIndex: 15,
              preventMapInteractions: false,
              labeling: { type: 'none' },
            }}
          />
        ))}

        {user && (
          <DHtmlMarker
            uniqueId="user-position"
            options={{
              coordinates: [user.lng, user.lat],
              html: isNavigating ? userArrowHtml(user.heading) : dotHtml(USER_DOT_COLOR, 18),
              anchor: [17, 17],
              zIndex: 40,
              preventMapInteractions: false,
              labeling: { type: 'none' },
            }}
          />
        )}
      </DMapWithError>

      {(mapError || keyRejected) && (
        <SafeAreaView
          pointerEvents="none"
          edges={['top']}
          style={styles.errorWrap}>
          <ThemedView type="backgroundElement" style={styles.errorCard}>
            {mapError ? (
              <ThemedText type="small" themeColor="danger">
                Не удалось загрузить карту 2ГИС — проверь подключение к
                интернету.
              </ThemedText>
            ) : (
              <>
                <ThemedText type="smallBold" themeColor="danger">
                  Ключ 2ГИС отклонён
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  Сервер 2ГИС не отдаёт тайлы. Проверь на dev.2gis.com, что у
                  ключа включены MapGL JS API и Map Tiles API и нет
                  ограничения по домену. Если не поможет — напиши на
                  api@2gis.com.
                </ThemedText>
              </>
            )}
          </ThemedView>
        </SafeAreaView>
      )}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  map: {
    flex: 1,
  },
  fallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.four,
    gap: Spacing.two,
  },
  hint: {
    textAlign: 'center',
    maxWidth: 320,
  },
  errorWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
  },
  errorCard: {
    padding: Spacing.two,
    borderRadius: Spacing.three,
    gap: Spacing.one,
  },
});
