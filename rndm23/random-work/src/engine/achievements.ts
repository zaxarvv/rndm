import { ACHIEVEMENTS } from '@/data/achievements';
import type { Adventure, Stats } from '@/types';

export function unlockAchievements(
  stats: Stats,
  adventures: Adventure[],
  cleanRouteCompleted = false,
): Stats {
  const validIds = new Set(ACHIEVEMENTS.map((achievement) => achievement.id));
  // Убираем ID достижений из старой системы, которых больше нет в актуальном списке.
  const currentAchievementIds = stats.achievements.filter((id) => validIds.has(id));
  const context = { stats, adventures, cleanRouteCompleted };
  const newly = ACHIEVEMENTS.filter(
    (achievement) =>
      !currentAchievementIds.includes(achievement.id) &&
      achievement.check(context),
  );

  const nextIds = [
    ...currentAchievementIds,
    ...newly.map((achievement) => achievement.id),
  ];

  if (
    newly.length === 0 &&
    currentAchievementIds.length === stats.achievements.length
  ) {
    return stats;
  }

  return {
    ...stats,
    achievements: nextIds,
  };
}
