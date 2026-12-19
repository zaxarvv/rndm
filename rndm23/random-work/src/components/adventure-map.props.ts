export type MapPoint = { lat: number; lng: number };

export type AdventureTarget = MapPoint & { id: string; emoji: string };

export type VisitedMapPoint = MapPoint & { id: string; name?: string };

export type AdventureMapProps = {
  targets: AdventureTarget[];
  route: MapPoint[];
  visited: VisitedMapPoint[];
  user: (MapPoint & { heading?: number | null }) | null;
  /** Показывать стрелку направления только во время навигации к выбранному заданию. */
  isNavigating?: boolean;
  accent: string;
  /** Каждое увеличение значения заново центрирует карту на пользователе. */
  recenterSignal?: number;
  onTargetPress?: (targetId: string) => void;
  selectedTargetId?: string | null;
};