import type { Adventure, Stats } from '@/types';
import { levelFromXp } from '@/utils/levels';

export type AchievementContext = {
  stats: Stats;
  adventures: Adventure[];
  cleanRouteCompleted?: boolean;
};

export type Achievement = {
  id: string;
  emoji: string;
  title: string;
  description: string;
  check: (ctx: AchievementContext) => boolean;
};

export const ACHIEVEMENTS: Achievement[] = [
  {
    id: 'first_task',
    emoji: '🎯',
    title: 'Первый шаг',
    description: 'Выполни одно задание',
    check: (ctx) => ctx.stats.totalTasksDone >= 1,
  },
  {
    id: 'first_adventure',
    emoji: '🧭',
    title: 'Начало пути',
    description: 'Заверши первое приключение',
    check: (ctx) => ctx.stats.completedAdventures >= 1,
  },
  {
    id: 'tasks_5',
    emoji: '⭐',
    title: 'В ритме приключений',
    description: 'Выполни 5 заданий',
    check: (ctx) => ctx.stats.totalTasksDone >= 5,
  },
  {
    id: 'adventures_3',
    emoji: '🥾',
    title: 'Покоритель маршрутов',
    description: 'Заверши 3 приключения',
    check: (ctx) => ctx.stats.completedAdventures >= 3,
  },
  {
    id: 'level_4',
    emoji: '🏅',
    title: 'Уверенный исследователь',
    description: 'Достигни 4 уровня',
    check: (ctx) => levelFromXp(ctx.stats.xp).level >= 4,
  },
  {
    id: 'tasks_35',
    emoji: '🧩',
    title: 'Мастер приключений',
    description: 'Выполни 35 заданий',
    check: (ctx) => ctx.stats.totalTasksDone >= 35,
  },
  {
    id: 'level_15',
    emoji: '🌟',
    title: 'Легенда путешествий',
    description: 'Достигни 15 уровня',
    check: (ctx) => levelFromXp(ctx.stats.xp).level >= 15,
  },
  {
    id: 'tasks_100',
    emoji: '👑',
    title: 'Непревзойдённый первооткрыватель',
    description: 'Выполни 100 заданий',
    check: (ctx) => ctx.stats.totalTasksDone >= 100,
  },
];
