import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useLocation } from '@/hooks/use-location';
import { useTheme } from '@/hooks/use-theme';
import { useApp } from '@/store/AppContext';
import { cleanSetTitle } from '@/utils/display';

export default function HomeScreen() {
  const theme = useTheme();
  const { activeRoute, generateRoute } = useApp();
  const { getCurrent } = useLocation();

  const [generating, setGenerating] = useState(false);

  const [generationError, setGenerationError] = useState<string | null>(null);

  const routeInProgress = Boolean(activeRoute.routeSet && activeRoute.tasks.some((task) => task.status !== 'completed'));

  const generate = async () => {
    if (generating) return;
    if (routeInProgress) {
      router.push('/routes');
      return;
    }
    setGenerating(true);
    setGenerationError(null);
    try {
      const origin = await getCurrent();
      if (!origin) throw new Error('Не удалось определить местоположение. Разреши доступ к геолокации и попробуй снова.');
      await generateRoute(origin);
      router.push('/routes');
    } catch (error) {
      setGenerationError(error instanceof Error ? error.message : 'Не удалось создать набор.');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <ThemedView style={styles.hero}>
          <ThemedText type="title" themeColor="primary" style={styles.logo}>
            RANDOM
          </ThemedText>
          <ThemedText type="subtitle" style={styles.tagline}>
            Открой город по-новому
          </ThemedText>
          <ThemedText themeColor="textSecondary" style={styles.hint}>
            Случайные задания, новые места и небольшие приключения в Нижнем Новгороде.
          </ThemedText>
        </ThemedView>

        {activeRoute.routeSet && (
          <Pressable onPress={() => router.push('/routes')} style={({ pressed }) => [pressed && styles.pressed]}>
            <ThemedView type="backgroundElement" style={styles.activeCard}>
              <ThemedText type="default" style={styles.activeTitle}>{cleanSetTitle(activeRoute.routeSet.title)}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">Выполнено {activeRoute.tasks.filter((task) => task.status === 'completed').length} из {activeRoute.tasks.length}</ThemedText>
              <ThemedText type="smallBold" themeColor="primary">{routeInProgress ? 'Продолжить путешествие →' : 'Путешествие завершено ✓'}</ThemedText>
            </ThemedView>
          </Pressable>
        )}



        <View style={styles.spacer} />

        {generationError && <ThemedText type="small" themeColor="danger">{generationError}</ThemedText>}

        <Pressable
          onPress={generate}
          disabled={generating}
          style={({ pressed }) => [
            styles.cta,
            { backgroundColor: theme.accent },
            generating && styles.ctaDisabled,
            pressed && styles.ctaPressed,
          ]}>
          {generating ? (
            <View style={styles.ctaBusy}>
              <ActivityIndicator color="#ffffff" />
              <ThemedText style={styles.ctaLabel}>Создаём путешествие…</ThemedText>
            </View>
          ) : (
            <ThemedText style={styles.ctaLabel}>{routeInProgress ? 'Продолжить путешествие' : activeRoute.routeSet ? 'Найти новое путешествие' : 'Сгенерировать путешествие'}</ThemedText>
          )}
        </Pressable>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.two,
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
    gap: Spacing.four,
  },
  hero: {
    alignItems: 'center',
    gap: Spacing.two,
    marginTop: Spacing.six,
  },
  logo: {
    fontSize: 40,
    lineHeight: 48,
    letterSpacing: 2,
  },
  tagline: {
    textAlign: 'center',
  },
  hint: {
    textAlign: 'center',
  },
  cta: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.three,
    borderRadius: Spacing.five,
  },
  spacer: {
    flex: 1,
  },
  ctaPressed: {
    opacity: 0.85,
  },
  ctaDisabled: {
    opacity: 0.7,
  },
  ctaBusy: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  ctaLabel: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: 700,
  },
  optionsCard: {
    gap: Spacing.two,
    padding: Spacing.three,
    borderRadius: Spacing.four,
  },
  activeCard: {
    padding: Spacing.three,
    borderRadius: Spacing.four,
    gap: Spacing.three,
  },
  activeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  activeEmoji: {
    fontSize: 40,
    lineHeight: 48,
  },
  activeBody: {
    flex: 1,
    gap: Spacing.half,
  },
  activeTitle: {
    fontWeight: 700,
  },
  activeTrack: {
    height: 6,
    borderRadius: Spacing.three,
    backgroundColor: 'rgba(128, 128, 128, 0.25)',
    overflow: 'hidden',
    marginTop: Spacing.one,
  },
  activeFill: {
    height: '100%',
    borderRadius: Spacing.three,
  },
  continueButton: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.two,
    borderRadius: Spacing.three,
  },
  continueLabel: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: 700,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  chipWrap: {
    borderRadius: Spacing.five,
  },
  chip: {
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.five,
  },
  pressed: {
    opacity: 0.7,
  },
});