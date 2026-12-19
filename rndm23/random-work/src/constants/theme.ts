/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://reactnativeunistyles.vercel.app), etc.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#141527',
    background: '#F3F3FA',
    backgroundElement: '#F1F0F8',
    backgroundSelected: '#E5E3F1',
    textSecondary: '#6B6E80',
    primary: '#6C5CE7',
    primarySoft: '#ECEAFB',
    accent: '#FF6B4A',
    accentSoft: '#FFEAE3',
    success: '#22B07D',
    successSoft: '#E0F5EC',
    warning: '#F2A33C',
    warningSoft: '#FCF0DE',
    danger: '#E5484D',
    /** Подложка стекла: полупрозрачная заливка поверх размытого фона. */
    glassFill: 'rgba(255, 255, 255, 0.58)',
    /** Более плотное стекло — для панелей поверх контента (шапки, док-бары). */
    glassFillStrong: 'rgba(255, 255, 255, 0.82)',
    /** Волосяная граница стекла (световой блик сверху + тень снизу). */
    glassStroke: 'rgba(255, 255, 255, 0.9)',
    /** Внешняя тень карточек. */
    shadow: '#1B1B33',
    /** Цвет текста на градиентных кнопках. */
    onGradient: '#FFFFFF',
  },
  dark: {
    text: '#F5F5FA',
    background: '#0B0B14',
    backgroundElement: '#20202E',
    backgroundSelected: '#2C2C40',
    textSecondary: '#9A9CB0',
    primary: '#8B7CFF',
    primarySoft: '#2D2947',
    accent: '#FF7A5C',
    accentSoft: '#40241D',
    success: '#3CCF9E',
    successSoft: '#17352A',
    warning: '#FFB84D',
    warningSoft: '#3A2E17',
    danger: '#F2555A',
    glassFill: 'rgba(30, 30, 48, 0.55)',
    glassFillStrong: 'rgba(18, 18, 32, 0.82)',
    glassStroke: 'rgba(255, 255, 255, 0.14)',
    shadow: '#000000',
    onGradient: '#FFFFFF',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

/** Радиусы скругления — единая шкала, чтобы углы не разъезжались по экранам. */
export const Radius = {
  sm: 12,
  md: 18,
  lg: 24,
  xl: 28,
  pill: 999,
} as const;

/**
 * Градиенты интерфейса. Рисуются через `experimental_backgroundImage`
 * (нативный CSS-градиент в React Native 0.86+), без доп. библиотек.
 */
export const Gradients = {
  /** Главный акцент: фиолетовый → розоватый. Кнопки и хайлайты. */
  primary: 'linear-gradient(135deg, #7C6BFF 0%, #A06BFF 55%, #C86BE8 100%)',
  /** Тёплый акцент: оранжевый → розовый. «Сгенерировать», «Я здесь». */
  accent: 'linear-gradient(135deg, #FF7A5C 0%, #FF5E8A 100%)',
  /** Уровень/опыт: индиго → голубой. */
  xp: 'linear-gradient(135deg, #4F7CFF 0%, #38C6F4 100%)',
  /** Успех: зелёный → бирюзовый. */
  success: 'linear-gradient(135deg, #2FCF8F 0%, #1FB2A6 100%)',
  /** Плашки-иконки: мягкая подложка под символы. */
  tilePrimary: 'linear-gradient(135deg, rgba(124,107,255,0.18) 0%, rgba(200,107,232,0.14) 100%)',
  tileAccent: 'linear-gradient(135deg, rgba(255,122,92,0.18) 0%, rgba(255,94,138,0.14) 100%)',
} as const;

/** Размытые цветовые пятна «аврора» под интерфейсом — за ними живёт стекло. */
export const Aurora = {
  light: [
    { color: 'rgba(124, 107, 255, 0.45)', top: -80, left: -60, size: 320 },
    { color: 'rgba(255, 122, 92, 0.32)', top: 140, left: 220, size: 280 },
    { color: 'rgba(56, 198, 244, 0.30)', top: 460, left: -90, size: 300 },
  ],
  dark: [
    { color: 'rgba(108, 92, 231, 0.40)', top: -80, left: -60, size: 320 },
    { color: 'rgba(255, 94, 138, 0.22)', top: 160, left: 200, size: 280 },
    { color: 'rgba(56, 130, 246, 0.26)', top: 480, left: -100, size: 300 },
  ],
} as const;

/** Тени — два уровня: обычные карточки и плавающие элементы. */
export const Shadow = {
  card: {
    shadowOpacity: 0.10,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 3,
  },
  floating: {
    shadowOpacity: 0.22,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 8,
  },
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
