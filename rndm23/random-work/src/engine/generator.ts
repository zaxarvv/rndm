import { SCENARIOS } from '@/data/scenarios';
import type { Adventure, GeoPoint, TimeBudget } from '@/types';
import { genId, random } from '@/utils/random';

export const DEFAULT_ORIGIN: GeoPoint = { lat: 55.7558, lng: 37.6173 };

export type GenerateAdventureInput = {
  time: TimeBudget;
  excludeScenarioId?: string;
  origin?: GeoPoint;
};

export function generateAdventure(input: GenerateAdventureInput): Adventure {
  const origin = input.origin ?? DEFAULT_ORIGIN;

  const candidates = SCENARIOS.filter(
    (scenario) => scenario.id !== input.excludeScenarioId,
  );
  const pool = candidates.length > 0 ? candidates : SCENARIOS;

  const scenario = pool[Math.floor(random() * pool.length)];

  const tasks = scenario
    .build({
      time: input.time,
      origin,
    })
    .sort((a, b) => a.order - b.order);

  return {
    id: genId('adv_'),
    title: scenario.title,
    emoji: scenario.emoji,
    timeBudget: input.time,
    scenarioId: scenario.id,
    tasks,
    status: 'active',
    createdAt: new Date().toISOString(),
    totalDistanceMeters: tasks.reduce(
      (sum, item) => sum + (item.distanceMeters ?? 0),
      0,
    ),
  };
}

