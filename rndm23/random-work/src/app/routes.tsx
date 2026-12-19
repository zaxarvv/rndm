import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useApp } from '@/store/AppContext';
import { cleanSetTitle, cleanTaskText } from '@/utils/display';
import { useLocation } from '@/hooks/use-location';

export default function RoutesScreen() {
  const theme = useTheme();
  const { activeRoute, selectRouteTask, resolveRouteTask, generateRoute } = useApp();
  const { getCurrent } = useLocation();
  const [busy, setBusy] = useState(false);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const tasks = activeRoute.tasks;
  const current = tasks.find((task) => task.id === activeRoute.currentTaskId) ?? null;
  const completed = tasks.filter((task) => task.status === 'completed').length;

  const findNewJourney = async () => {
    if (busy) return;
    setBusy(true);
    setGenerationError(null);
    try {
      const origin = await getCurrent();
      if (!origin) throw new Error('Не удалось определить местоположение. Разреши доступ к геолокации.');
      await generateRoute(origin);
    } catch (error) {
      setGenerationError(error instanceof Error ? error.message : 'Не удалось найти новое путешествие.');
    } finally {
      setBusy(false);
    }
  };

  const resolve = async (status: 'completed' | 'skipped') => {
    if (!current || busy) return;
    setBusy(true);
    try { await resolveRouteTask(current.id, status); }
    finally { setBusy(false); }
  };

  if (!activeRoute.routeSet) {
    return (
      <ThemedView style={styles.container}>
        <SafeAreaView style={styles.empty}>
          <ThemedText type="subtitle">Нет активного набора</ThemedText>
          <ThemedText themeColor="textSecondary">Создай путешествие на главной странице.</ThemedText>
          <Pressable onPress={() => router.replace('/(tabs)')} style={[styles.button, { backgroundColor: theme.accent }]}>
            <ThemedText style={styles.buttonText}>На главную</ThemedText>
          </Pressable>
        </SafeAreaView>
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView edges={['top', 'bottom']} style={styles.safe}>
        <View style={styles.header}>
          <ThemedText type="subtitle">{cleanSetTitle(activeRoute.routeSet.title)}</ThemedText>
          <ThemedText type="smallBold" themeColor="primary">Выполнено {completed} из {tasks.length}</ThemedText>
        </View>

        {current ? (
          <ThemedView type="backgroundElement" style={styles.currentCard}>
            <ThemedText type="smallBold" themeColor="primary">ТЕКУЩЕЕ ЗАДАНИЕ</ThemedText>
            <ThemedText type="subtitle">{cleanTaskText(current.place_title)}</ThemedText>
            {cleanTaskText(current.description) ? <ThemedText>{cleanTaskText(current.description)}</ThemedText> : null}
            <ThemedText type="smallBold" themeColor="primary">+25 XP за выполнение</ThemedText>
            <View style={styles.actions}>
              <Pressable disabled={busy || current.status === 'completed'} onPress={() => void resolve('completed')} style={[styles.button, { backgroundColor: theme.success, flex: 1 }, busy && styles.disabled]}>
                <ThemedText style={styles.buttonText}>Сделано ✓</ThemedText>
              </Pressable>
              <Pressable disabled={busy || current.status === 'completed'} onPress={() => void resolve('skipped')} style={[styles.button, { backgroundColor: theme.backgroundSelected, flex: 1 }, busy && styles.disabled]}>
                <ThemedText>Пропустить</ThemedText>
              </Pressable>
            </View>
            <Pressable onPress={() => router.push('/(tabs)/map')} style={styles.mapLink}>
              <ThemedText type="smallBold" themeColor="primary">Показать на карте</ThemedText>
            </Pressable>
          </ThemedView>
        ) : (
          <ThemedView type="backgroundElement" style={styles.currentCard}>
            <ThemedText type="subtitle">Набор завершён</ThemedText>
            <ThemedText themeColor="textSecondary">{tasks.every((task) => task.status === 'completed') ? 'Все задания выполнены. Можно найти новое путешествие.' : 'В этом пакете остались задания. Вернись к пропущенным, чтобы завершить путешествие.'}</ThemedText>
            {tasks.length > 0 && tasks.every((task) => task.status === 'completed') && (
              <Pressable disabled={busy} onPress={() => void findNewJourney()} style={[styles.button, { backgroundColor: theme.accent }, busy && styles.disabled]}>
                <ThemedText style={styles.buttonText}>{busy ? 'Ищем путешествие…' : 'Найти новое путешествие'}</ThemedText>
              </Pressable>
            )}
            {generationError ? <ThemedText type="small" themeColor="danger">{generationError}</ThemedText> : null}
          </ThemedView>
        )}

        <ThemedText type="default">Все задания</ThemedText>
        <ScrollView contentContainerStyle={styles.list}>
          {tasks.map((task) => {
            const selected = task.id === activeRoute.currentTaskId;
            
            return (
              <Pressable key={task.id} onPress={() => void selectRouteTask(task.id)}>
                <ThemedView type="backgroundElement" style={[styles.task, selected && { borderColor: theme.primary, borderWidth: 2 }]}>
                  <View style={styles.taskTop}>
                    <ThemedText type="smallBold">{cleanTaskText(task.place_title)}</ThemedText>
                    <ThemedText type="small" themeColor={task.status === 'completed' ? 'success' : 'textSecondary'}>{task.status === 'completed' ? 'Готово' : task.status === 'skipped' ? 'Пропущено' : 'Ожидает'}</ThemedText>
                  </View>
                  {cleanTaskText(task.description) ? <ThemedText type="small" themeColor="textSecondary">{cleanTaskText(task.description)}</ThemedText> : null}
                  <ThemedText type="small" themeColor="textSecondary">+25 XP</ThemedText>
                </ThemedView>
              </Pressable>
            );
          })}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 }, safe: { flex: 1, paddingHorizontal: Spacing.four, paddingTop: Spacing.three, gap: Spacing.three },
  header: { gap: Spacing.one }, currentCard: { padding: Spacing.three, borderRadius: Spacing.four, gap: Spacing.two },
  actions: { flexDirection: 'row', gap: Spacing.two }, button: { minHeight: 44, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, borderRadius: Spacing.three, alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: '#fff', fontWeight: '700' }, mapLink: { alignSelf: 'flex-start', paddingTop: Spacing.one }, list: { gap: Spacing.two, paddingBottom: Spacing.four },
  task: { padding: Spacing.three, borderRadius: Spacing.three, gap: Spacing.one, borderWidth: 1, borderColor: 'transparent' }, taskTop: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.two }, disabled: { opacity: 0.5 }, empty: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: Spacing.four, gap: Spacing.three },
});
