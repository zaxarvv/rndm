import type { MapPoint } from '@/components/adventure-map.props';

const ROUTING_KEY = process.env.EXPO_PUBLIC_2GIS_ROUTING_KEY ?? '';
const ROUTING_URL = 'https://routing.api.2gis.com/routing/7.0.0/global';

type GeometryPart = { selection?: string };
type Maneuver = { outcoming_path?: { geometry?: GeometryPart[] } };
type RouteOption = {
  begin_pedestrian_path?: { geometry?: { selection?: string } };
  end_pedestrian_path?: { geometry?: { selection?: string } };
  maneuvers?: Maneuver[];
  total_distance?: number;
  total_duration?: number;
};
type RoutingResponse = { result?: RouteOption[]; message?: string | null; error?: string };

function parseLineString(wkt: string | undefined, output: MapPoint[]) {
  if (!wkt) return;
  const match = wkt.match(/LINESTRING\s*\((.*)\)/i);
  if (!match) return;
  for (const pair of match[1].split(',')) {
    const [lngText, latText] = pair.trim().split(/\s+/);
    const lng = Number(lngText);
    const lat = Number(latText);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      const previous = output[output.length - 1];
      if (!previous || previous.lat !== lat || previous.lng !== lng) output.push({ lat, lng });
    }
  }
}

export type WalkingRoute = { points: MapPoint[]; distanceMeters: number; durationSeconds: number };

export async function buildWalkingRoute(origin: MapPoint, destination: MapPoint): Promise<WalkingRoute> {
  if (!ROUTING_KEY) {
    throw new Error('Не задан ключ 2ГИС Routing API. Нужен ключ с доступом к маршрутизации.');
  }

  const response = await fetch(`${ROUTING_URL}?key=${encodeURIComponent(ROUTING_KEY)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      points: [
        { type: 'stop', lon: origin.lng, lat: origin.lat },
        { type: 'stop', lon: destination.lng, lat: destination.lat },
      ],
      transport: 'walking',
      output: 'detailed',
      locale: 'ru',
      route_mode: 'fastest',
    }),
  });

  const payload = await response.json() as RoutingResponse;
  if (!response.ok) {
    if (response.status === 429) {
      throw new Error('Сервис 2ГИС временно ограничил частоту запросов. Подожди немного и попробуй снова.');
    }
    throw new Error(payload.message || payload.error || `2ГИС не построил маршрут (HTTP ${response.status}). Проверь доступ Routing API для ключа.`);
  }

  const option = payload.result?.[0];
  if (!option) throw new Error(payload.message || '2ГИС не нашёл пешеходный маршрут между этими точками.');

  const points: MapPoint[] = [];
  parseLineString(option.begin_pedestrian_path?.geometry?.selection, points);
  for (const maneuver of option.maneuvers ?? []) {
    for (const geometry of maneuver.outcoming_path?.geometry ?? []) parseLineString(geometry.selection, points);
  }
  parseLineString(option.end_pedestrian_path?.geometry?.selection, points);

  if (points.length < 2) throw new Error('2ГИС вернул маршрут без геометрии. Проверь настройки Routing API.');
  return {
    points,
    distanceMeters: option.total_distance ?? 0,
    durationSeconds: option.total_duration ?? 0,
  };
}
