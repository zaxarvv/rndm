import * as Location from 'expo-location';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { GeoPoint } from '@/types';

export type LocationPermission = 'idle' | 'granted' | 'denied';
export type LocationState = 'idle' | 'locating' | 'ready' | 'denied';

export type UseLocationResult = {
  state: LocationState;
  error: string | null;
  current: GeoPoint | null;
  start: () => Promise<void>;
  stop: () => void;
  getCurrent: () => Promise<GeoPoint | null>;
};

const FRESH_FIX_MAX_AGE_MS = 60_000;
const FRESH_FIX_REQUIRED_ACCURACY = 1000;
const FIX_TIMEOUT_MS = 5_000;

function toPoint(location: Location.LocationObject): GeoPoint & { heading?: number | null } {
  return {
    lat: location.coords.latitude,
    lng: location.coords.longitude,
    heading: location.coords.heading,
  };
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(null);
      },
    );
  });
}

export function useLocation(): UseLocationResult {
  const [permission, setPermission] = useState<LocationPermission>('idle');
  const [current, setCurrent] = useState<GeoPoint | null>(null);
  const [error, setError] = useState<string | null>(null);
  const subscriptionRef = useRef<Location.LocationSubscription | null>(null);
  const permissionRef = useRef<LocationPermission>('idle');

  const ensurePermission = useCallback(async (): Promise<boolean> => {
    if (permissionRef.current === 'granted') return true;
    if (permissionRef.current === 'denied') return false;

    const response = await Location.requestForegroundPermissionsAsync();
    const next: LocationPermission = response.granted ? 'granted' : 'denied';
    permissionRef.current = next;
    setPermission(next);
    return response.granted;
  }, []);

  const stop = useCallback(() => {
    subscriptionRef.current?.remove();
    subscriptionRef.current = null;
  }, []);

  const start = useCallback(async () => {
    setError(null);

    const granted = await ensurePermission();
    if (!granted) {
      setError('Доступ к геопозиции не разрешён');
      return;
    }

    const subscription = await Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.High,
        distanceInterval: 5,
        timeInterval: 2000,
      },
      (location) => {
        setCurrent(toPoint(location));
      },
      (reason) => setError(reason),
    );

    subscriptionRef.current?.remove();
    subscriptionRef.current = subscription;
  }, [ensurePermission]);

  const getCurrent = useCallback(async (): Promise<GeoPoint | null> => {
    const granted = await ensurePermission();
    if (!granted) return null;

    const fresh = await withTimeout(
      Location.getLastKnownPositionAsync({
        maxAge: FRESH_FIX_MAX_AGE_MS,
        requiredAccuracy: FRESH_FIX_REQUIRED_ACCURACY,
      }),
      FIX_TIMEOUT_MS,
    );
    if (fresh) return toPoint(fresh);

    const position = await withTimeout(
      Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      }),
      FIX_TIMEOUT_MS,
    );
    return position ? toPoint(position) : null;
  }, [ensurePermission]);

  useEffect(() => stop, [stop]);

  const state: LocationState =
    permission === 'denied' ? 'denied' : current ? 'ready' : 'locating';

  return { state, error, current, start, stop, getCurrent };
}
