import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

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

const MAPGL_SCRIPT_URL = 'https://mapgl.2gis.com/api/js/v1';
const MAP_KEY = process.env.EXPO_PUBLIC_2GIS_MAPGL_KEY ?? '';
const DEFAULT_CENTER: [number, number] = [43.9900, 56.3260];
const DEFAULT_ZOOM = 12;
const USER_ZOOM = 15;
const TASK_ZOOM = 16;
const FLY_OPTIONS = { animate: true, duration: 800 };
const USER_DOT_COLOR = '#2F6BFF';
const VISITED_DOT_COLOR = '#9A9CB0';
const FOLLOW_MOVE_METERS = 50;
const NEARBY_TARGETS_METERS = 3500;
const PROGRAMMATIC_MOVE_GRACE_MS = 1800;

type Bounds = { southWest: [number, number]; northEast: [number, number] };
type Camera = { center: [number, number]; zoom: number };
type MapglEvent = { isUser?: boolean };
type MapglMarker = { destroy: () => void; getContent?: () => HTMLElement | null };
type MapglPolyline = { destroy: () => void };
type MapglMap = {
  on: (event: string, callback: (event?: MapglEvent) => void) => void;
  off: (event: string, callback: (event?: MapglEvent) => void) => void;
  destroy: () => void;
  flyTo: (point: { lat: number; lng: number }, zoom: number, options?: Record<string, unknown>) => void;
  fitBounds: (bounds: Bounds, options?: Record<string, unknown>) => void;
};
type MapglGlobal = {
  Map: new (container: HTMLElement, options: Record<string, unknown>) => MapglMap;
  HtmlMarker: new (map: MapglMap, options: Record<string, unknown>) => MapglMarker;
  Polyline: new (map: MapglMap, options: Record<string, unknown>) => MapglPolyline;
};

declare global {
  interface Window { mapgl?: MapglGlobal }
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
  if (user) return { center: [user.lng, user.lat], zoom: USER_ZOOM };
  if (!targets.length) return { center: DEFAULT_CENTER, zoom: DEFAULT_ZOOM };
  const bounds = boundsOf(targets);
  return {
    center: [
      (bounds.southWest[0] + bounds.northEast[0]) / 2,
      (bounds.southWest[1] + bounds.northEast[1]) / 2,
    ],
    zoom: 13,
  };
}

function dotHtml(color: string, size: number): string {
  return `<div style="width:${size}px;height:${size}px;border-radius:50%;box-sizing:border-box;background:${color};border:2.5px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.45);"></div>`;
}

function targetHtml(color: string, emoji: string, selected: boolean): string {
  const safeEmoji = emoji || '📍';
  const size = selected ? 48 : 38;
  const outer = selected ? 52 : 42;
  const border = selected ? 1.5 : 2;
  const font = selected ? 21 : 18;
  const glow = '0 1px 4px rgba(0,0,0,.35)';
  const borderColor = selected ? '#2F80FF' : '#fff';
  return `<div style="width:${outer}px;height:${outer+8}px;display:flex;align-items:flex-start;justify-content:center;"><div style="width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;background:${color};border:${border}px solid ${borderColor};box-sizing:border-box;border-radius:50% 50% 50% 0;transform:rotate(-45deg);box-shadow:${glow};"><span style="font-size:${font}px;line-height:1;transform:rotate(45deg);">${safeEmoji}</span></div></div>`;
}

function userArrowHtml(heading?: number | null): string {
  const rotation = Number.isFinite(heading) ? Number(heading) : 0;
  return `<div style="width:34px;height:34px;display:flex;align-items:center;justify-content:center;transform:rotate(${rotation}deg);filter:drop-shadow(0 1px 3px rgba(0,0,0,.45))"><svg width="32" height="32" viewBox="0 0 32 32"><circle cx="16" cy="16" r="14" fill="#2F6BFF" stroke="white" stroke-width="2"/><path d="M16 4 L23 23 L16 19 L9 23 Z" fill="white"/></svg></div>`;
}

export function AdventureMap({ targets, route, visited, user, accent, recenterSignal, onTargetPress, selectedTargetId, isNavigating = false }: AdventureMapProps) {
  const scheme = useColorScheme();
  const mapContainerRef = useRef<HTMLElement | null>(null);
  const mapRef = useRef<MapglMap | null>(null);
  const mapglRef = useRef<MapglGlobal | null>(null);
  const markersRef = useRef<MapglMarker[]>([]);
  const polylineRef = useRef<MapglPolyline | null>(null);
  const mapReadyRef = useRef(false);
  const userPannedRef = useRef(false);
  const isMountedRef = useRef(false);
  const lastCenterRef = useRef<MapPoint | null>(null);
  const appliedTargetsKeyRef = useRef<string | null>(null);
  const programmaticMoveUntilRef = useRef(0);
  const userRef = useRef(user);
  const targetsRef = useRef(targets);
  const selectedTargetIdRef = useRef<string | null>(selectedTargetId ?? null);
  const handledRecenterRef = useRef(0);
  const [scriptLoaded, setScriptLoaded] = useState(false);
  const [mapError, setMapError] = useState(false);

  const targetsKey = JSON.stringify(targets);
  const routeKey = JSON.stringify(route);
  const visitedKey = JSON.stringify(visited);
  const stableTargets = useMemo(() => JSON.parse(targetsKey) as AdventureTarget[], [targetsKey]);
  const stableRoute = useMemo(() => JSON.parse(routeKey) as MapPoint[], [routeKey]);
  const stableVisited = useMemo(() => JSON.parse(visitedKey) as VisitedMapPoint[], [visitedKey]);
  const [initialCamera] = useState<Camera>(() => cameraFor(user, targets));

  const fitTargets = useCallback(() => {
    if (!mapReadyRef.current || !mapRef.current) return;
    const points = targetsRef.current;
    if (!points.length) return;
    appliedTargetsKeyRef.current = targetsKey;
    programmaticMoveUntilRef.current = Date.now() + PROGRAMMATIC_MOVE_GRACE_MS;
    mapRef.current.fitBounds(boundsOf(points), { padding: 48, animation: { duration: 600 } });
  }, [targetsKey]);

  const syncCamera = useCallback((force = false) => {
    if (!mapReadyRef.current || !mapRef.current || (!force && userPannedRef.current)) return;
    const current = userRef.current;
    const points = targetsRef.current;
    const targetsChanged = appliedTargetsKeyRef.current !== targetsKey;
    if (!current) {
      if (targetsChanged) fitTargets();
      return;
    }
    const last = lastCenterRef.current;
    const moved = !last || haversineMeters(last, current) >= FOLLOW_MOVE_METERS;
    if (!force && !moved && !targetsChanged) return;
    programmaticMoveUntilRef.current = Date.now() + PROGRAMMATIC_MOVE_GRACE_MS;
    lastCenterRef.current = { lat: current.lat, lng: current.lng };
    appliedTargetsKeyRef.current = targetsKey;
    const farthest = points.reduce((max, point) => Math.max(max, haversineMeters(current, point)), 0);
    if (points.length && farthest <= NEARBY_TARGETS_METERS) {
      mapRef.current.fitBounds(boundsOf([...points, current]), { padding: 60, maxZoom: USER_ZOOM, animation: { duration: 700 } });
    } else {
      mapRef.current.flyTo({ lat: current.lat, lng: current.lng }, USER_ZOOM, { animate: true, duration: 800 });
    }
  }, [fitTargets, targetsKey]);

  useEffect(() => {
    isMountedRef.current = true;
    if (!MAP_KEY) return () => { isMountedRef.current = false; };
    let cancelled = false;
    const existing = window.mapgl;
    if (existing) {
      mapglRef.current = existing;
      setScriptLoaded(true);
      return () => { cancelled = true; isMountedRef.current = false; };
    }
    const script = document.createElement('script');
    script.src = `${MAPGL_SCRIPT_URL}?key=${encodeURIComponent(MAP_KEY)}`;
    script.async = true;
    script.onload = () => {
      if (cancelled) return;
      if (window.mapgl) {
        mapglRef.current = window.mapgl;
        setScriptLoaded(true);
      } else setMapError(true);
    };
    script.onerror = () => { if (!cancelled) setMapError(true); };
    document.head.appendChild(script);
    return () => { cancelled = true; isMountedRef.current = false; };
  }, []);

  useEffect(() => {
    if (!isMountedRef.current || !MAP_KEY || !scriptLoaded || !mapglRef.current) return;
    const node = mapContainerRef.current;
    if (!node || mapRef.current) return;
    const mapgl = mapglRef.current;
    const map = new mapgl.Map(node, {
      key: MAP_KEY,
      center: initialCamera.center,
      zoom: initialCamera.zoom,
      lang: 'ru',
      style: scheme === 'dark' ? 'dark' : 'light',
      zoomControl: false,
      trafficControl: false,
      copyright: 'bottomRight',
    });
    mapRef.current = map;
    mapReadyRef.current = true;
    const onMoveEnd = (event?: MapglEvent) => {
      if (Date.now() < programmaticMoveUntilRef.current || event?.isUser === false) return;
      userPannedRef.current = true;
    };
    map.on('moveend', onMoveEnd);
    syncCamera();
    return () => {
      map.off('moveend', onMoveEnd);
      markersRef.current.forEach((marker) => marker.destroy());
      markersRef.current = [];
      polylineRef.current?.destroy();
      polylineRef.current = null;
      map.destroy();
      mapRef.current = null;
      mapReadyRef.current = false;
    };
  }, [scriptLoaded, scheme, initialCamera, syncCamera]);

  useEffect(() => { userRef.current = user; syncCamera(); }, [user, syncCamera]);
  useEffect(() => { targetsRef.current = targets; syncCamera(); }, [targets, targetsKey, syncCamera]);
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

  useEffect(() => {
    if (!mapReadyRef.current || !mapRef.current || !mapglRef.current) return;
    markersRef.current.forEach((marker) => marker.destroy());
    markersRef.current = [];
    polylineRef.current?.destroy();
    polylineRef.current = null;
    const mapgl = mapglRef.current;
    const map = mapRef.current;
    if (stableRoute.length >= 2) {
      polylineRef.current = new mapgl.Polyline(map, {
        coordinates: stableRoute.map((point) => [point.lng, point.lat]),
        color: accent,
        width: 4,
        interactive: false,
      });
    }
    stableTargets.forEach((target) => {
      const marker = new mapgl.HtmlMarker(map, {
        coordinates: [target.lng, target.lat],
        html: targetHtml(accent, target.emoji, target.id === selectedTargetId),
        anchor: target.id === selectedTargetId ? [26, 60] : [21, 49],
        zIndex: target.id === selectedTargetId ? 30 : 20,
        interactive: true,
        preventMapInteractions: false,
        labeling: { type: 'none' },
      });
      marker.getContent?.()?.addEventListener('click', () => onTargetPress?.(target.id));
      markersRef.current.push(marker);
    });
    stableVisited.forEach((place) => markersRef.current.push(new mapgl.HtmlMarker(map, {
      coordinates: [place.lng, place.lat],
      html: dotHtml(VISITED_DOT_COLOR, 14),
      anchor: [7, 7], zIndex: 15, preventMapInteractions: false,
      labeling: { type: 'none' },
    })));
    if (user) markersRef.current.push(new mapgl.HtmlMarker(map, {
      coordinates: [user.lng, user.lat],
      html: isNavigating ? userArrowHtml(user.heading) : dotHtml(USER_DOT_COLOR, 18),
      anchor: [9, 9], zIndex: 40, preventMapInteractions: false,
      labeling: { type: 'none' },
    }));
  }, [stableRoute, stableTargets, stableVisited, user, accent, onTargetPress, selectedTargetId, isNavigating]);

  if (!MAP_KEY) {
    return <ThemedView style={styles.fallback}><ThemedText type="smallBold">Карта 2ГИС не настроена</ThemedText><ThemedText type="small" themeColor="textSecondary" style={styles.hint}>Добавь EXPO_PUBLIC_2GIS_MAPGL_KEY в .env и перезапусти Expo</ThemedText></ThemedView>;
  }
  return <ThemedView style={styles.container}>
    <View ref={(element) => { mapContainerRef.current = element as unknown as HTMLElement | null; }} style={styles.map} />
    {mapError && <ThemedView type="backgroundElement" style={styles.errorCard}><ThemedText type="small" themeColor="danger">Не удалось загрузить карту 2ГИС. Проверь API-ключ и подключение к интернету</ThemedText></ThemedView>}
  </ThemedView>;
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  map: { flex: 1 },
  fallback: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.four, gap: Spacing.two },
  hint: { textAlign: 'center', maxWidth: 320 },
  errorCard: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: Spacing.three, paddingTop: Spacing.two, paddingBottom: Spacing.one },
});
